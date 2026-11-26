import type { Context } from "hono";
import { type SSEStreamingApi, streamSSE } from "hono/streaming";
import type { PrincipalLiveTopic } from "./live-profile";
import { record } from "./perf";

export type PatchElementsMode = "outer" | "replace";

export type WritePatchOptions = {
  mode?: PatchElementsMode;
};

/**
 * Cart identity for SSE fan-out. Guests are keyed by tabId so a tab can
 * subscribe before its guest row exists (row is created on first add).
 */
export type StreamKey = `user:${number}` | `tab:${string}` | `page:${string}`;

export const userStreamKey = (userId: number): StreamKey => `user:${userId}`;
export const tabStreamKey = (tabId: string): StreamKey => `tab:${tabId}`;
export const pageStreamKey = (pageInstanceId: string): StreamKey => `page:${pageInstanceId}`;

export type LivePatch =
  | string
  | {
      html: string;
      topic: PrincipalLiveTopic;
      mode?: PatchElementsMode;
    };

function normalizePatch(fragment: LivePatch): {
  html: string;
  topic: PrincipalLiveTopic;
  mode?: PatchElementsMode;
} {
  if (typeof fragment === "string") {
    return { html: fragment, topic: "cart.badge" };
  }
  return fragment;
}

type TrackedConnection = {
  stream: SSEStreamingApi;
  topics: Set<PrincipalLiveTopic>;
};

/**
 * In-process fan-out for principal-scoped live patches.
 * Swap for Redis/NATS by implementing the same interface and publishing
 * `live:{streamKey}:{topic}` across nodes while keeping local SSE writers here.
 */
class InMemoryLiveBus {
  private readonly byPrincipal = new Map<StreamKey, Set<TrackedConnection>>();
  private readonly interest = new Map<string, number>();

  private interestKey(streamKey: StreamKey, topic: PrincipalLiveTopic): string {
    return `${streamKey}:${topic}`;
  }

  hasSubscribers(streamKey: StreamKey, topic: PrincipalLiveTopic): boolean {
    return (this.interest.get(this.interestKey(streamKey, topic)) ?? 0) > 0;
  }

  private bumpInterest(streamKey: StreamKey, topics: Iterable<PrincipalLiveTopic>, delta: number) {
    for (const topic of topics) {
      const key = this.interestKey(streamKey, topic);
      const next = (this.interest.get(key) ?? 0) + delta;
      if (next <= 0) this.interest.delete(key);
      else this.interest.set(key, next);
    }
  }

  async publish(streamKey: StreamKey, patches: LivePatch[]): Promise<void> {
    const connections = this.byPrincipal.get(streamKey);
    if (!connections || connections.size === 0) return;

    const normalized = patches.map(normalizePatch);

    for (const tracked of [...connections]) {
      try {
        for (const patch of normalized) {
          if (!tracked.topics.has(patch.topic)) continue;
          await writePatch(tracked.stream, patch.html, { mode: patch.mode });
        }
      } catch {
        this.untrack(streamKey, tracked);
      }
    }
  }

  publishToUser(userId: number, patches: LivePatch[]): Promise<void> {
    return this.publish(userStreamKey(userId), patches);
  }

  private untrack(streamKey: StreamKey, tracked: TrackedConnection) {
    const set = this.byPrincipal.get(streamKey);
    if (!set) return;
    set.delete(tracked);
    this.bumpInterest(streamKey, tracked.topics, -1);
    if (set.size === 0) this.byPrincipal.delete(streamKey);
  }

  stats(): { sseConnections: number; distinctPrincipals: number } {
    let sseConnections = 0;
    for (const set of this.byPrincipal.values()) {
      sseConnections += set.size;
    }
    return {
      sseConnections,
      distinctPrincipals: this.byPrincipal.size,
    };
  }

  track(streamKey: StreamKey, topics: PrincipalLiveTopic[], stream: SSEStreamingApi) {
    const topicSet = new Set(topics);
    const tracked: TrackedConnection = { stream, topics: topicSet };

    let set = this.byPrincipal.get(streamKey);
    if (!set) {
      set = new Set();
      this.byPrincipal.set(streamKey, set);
    }
    set.add(tracked);
    this.bumpInterest(streamKey, topicSet, 1);

    return () => this.untrack(streamKey, tracked);
  }
}

export const liveBus = new InMemoryLiveBus();

export function pushToUser(userId: number, htmlFragments: LivePatch[]) {
  return liveBus.publishToUser(userId, htmlFragments);
}

/** One Datastar `elements` line must be a full rooted fragment; template HTML is often multiline. */
export function compactElementPatchHtml(html: string): string {
  return html.replace(/\s+/g, " ").trim();
}

export function writePatch(stream: SSEStreamingApi, html: string, options?: WritePatchOptions) {
  const lines: string[] = [];
  if (options?.mode) {
    lines.push(`mode ${options.mode}`);
  }
  lines.push(...html.split(/\r\n|\r|\n/).map((line) => `elements ${line}`));
  const data = lines.join("\n");

  return stream.writeSSE({
    event: "datastar-patch-elements",
    data,
  });
}

export function writeSignals(stream: SSEStreamingApi, signals: Record<string, unknown>) {
  return stream.writeSSE({
    event: "datastar-patch-signals",
    data: `signals ${JSON.stringify(signals)}`,
  });
}

function instrumentFirstPatch(
  stream: SSEStreamingApi,
  connectStart: number,
  onFirst: (elapsedMs: number) => void,
): SSEStreamingApi {
  let recorded = false;
  const writeSSE = stream.writeSSE.bind(stream);
  stream.writeSSE = async (payload) => {
    const result = await writeSSE(payload);
    if (!recorded) {
      recorded = true;
      onFirst(performance.now() - connectStart);
    }
    return result;
  };
  return stream;
}

export type SseElementPatch =
  | string
  | {
      html: string;
      mode?: PatchElementsMode;
    };

/** One-shot SSE response that patches elements (and optional signals), then closes. */
export function sseElementPatches(
  c: Context,
  htmlFragments: SseElementPatch[],
  signals?: Record<string, unknown>,
) {
  return streamSSE(c, async (stream) => {
    const connectStart = performance.now();
    const path = `${c.req.method} ${c.req.path}`;
    instrumentFirstPatch(stream, connectStart, (ms) => {
      record("sse.oneshot", ms, { path }, "sse:oneshot");
    });
    for (const fragment of htmlFragments) {
      if (typeof fragment === "string") {
        await writePatch(stream, fragment);
      } else {
        await writePatch(stream, fragment.html, { mode: fragment.mode });
      }
    }
    if (signals) {
      await writeSignals(stream, signals);
    }
  });
}

type BunServer = {
  timeout?: (req: Request, seconds: number) => void;
};

export type LiveSseExtraTrack = {
  key: StreamKey;
  topics: readonly PrincipalLiveTopic[];
};

export function openLiveSse(
  c: Context,
  key: StreamKey,
  topics: PrincipalLiveTopic[],
  onOpen: (stream: SSEStreamingApi) => Promise<void> | void,
  extraTracks: readonly LiveSseExtraTrack[] = [],
) {
  const server = (c.env as { server?: BunServer } | undefined)?.server;
  server?.timeout?.(c.req.raw, 0);

  return streamSSE(c, async (stream) => {
    const connectStart = performance.now();
    const topicLabel = topics.join(",");
    const path = `${c.req.method} ${c.req.path}`;
    instrumentFirstPatch(stream, connectStart, (ms) => {
      record("sse.initial", ms, { topics: topicLabel, key, path }, "sse:initial");
    });

    const untrackAll = [
      liveBus.track(key, topics, stream),
      ...extraTracks.map((track) => liveBus.track(track.key, [...track.topics], stream)),
    ];

    await new Promise<void>((resolve) => {
      stream.onAbort(() => {
        for (const untrack of untrackAll) untrack();
        resolve();
      });

      void Promise.resolve(onOpen(stream)).catch(() => {
        resolve();
      });
    });
  });
}

/** @deprecated use openLiveSse */
export const openSse = openLiveSse;
