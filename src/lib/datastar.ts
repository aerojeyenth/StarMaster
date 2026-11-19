import type { Context } from "hono";
import { type SSEStreamingApi, streamSSE } from "hono/streaming";
import { record } from "./perf";

/** Channels a cart SSE connection can subscribe to. */
export type SseChannel = "badge" | "order-cart";

type TrackedStream = {
  stream: SSEStreamingApi;
  channels: Set<SseChannel>;
};

/**
 * Cart identity for SSE fan-out. Guests are keyed by tabId so a tab can
 * subscribe before its guest row exists (row is created on first add).
 */
export type StreamKey = `user:${number}` | `tab:${string}`;

export const userStreamKey = (userId: number): StreamKey => `user:${userId}`;
export const tabStreamKey = (tabId: string): StreamKey => `tab:${tabId}`;

/** Open SSE writers keyed by cart identity. */
export const userStreams = new Map<StreamKey, Set<TrackedStream>>();

export type PatchElementsMode = "outer" | "replace";

export type WritePatchOptions = {
  mode?: PatchElementsMode;
};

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

export function writePatch(stream: SSEStreamingApi, html: string, options?: WritePatchOptions) {
  // Hono's writeSSE already prefixes each line with `data: `.
  // Only add Datastar's `elements ` line prefix here — otherwise multiline
  // patches become `data: data: elements ...` and Datastar ignores them.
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

/** One-shot SSE response that patches elements (and optional signals), then closes. */
export function sseElementPatches(
  c: Context,
  htmlFragments: string[],
  signals?: Record<string, unknown>,
) {
  return streamSSE(c, async (stream) => {
    const connectStart = performance.now();
    const path = `${c.req.method} ${c.req.path}`;
    instrumentFirstPatch(stream, connectStart, (ms) => {
      record("sse.oneshot", ms, { path }, "sse:oneshot");
    });
    for (const html of htmlFragments) {
      await writePatch(stream, html);
    }
    if (signals) {
      await writeSignals(stream, signals);
    }
  });
}

export type PatchFragment =
  | string
  | {
      html: string;
      channel: SseChannel;
      mode?: PatchElementsMode;
    };

function normalizeFragment(fragment: PatchFragment): {
  html: string;
  channel: SseChannel;
  mode?: PatchElementsMode;
} {
  // Bare strings default to badge — every page has #cart-badge.
  if (typeof fragment === "string") {
    return { html: fragment, channel: "badge" };
  }
  return fragment;
}

export async function pushToStreams(key: StreamKey, htmlFragments: PatchFragment[]) {
  const streams = userStreams.get(key);
  if (!streams || streams.size === 0) return;

  const patches = htmlFragments.map(normalizeFragment);

  for (const tracked of [...streams]) {
    try {
      for (const patch of patches) {
        if (!tracked.channels.has(patch.channel)) continue;
        await writePatch(tracked.stream, patch.html, { mode: patch.mode });
      }
    } catch {
      streams.delete(tracked);
    }
  }

  if (streams.size === 0) {
    userStreams.delete(key);
  }
}

export function pushToUser(userId: number, htmlFragments: PatchFragment[]) {
  return pushToStreams(userStreamKey(userId), htmlFragments);
}

type BunServer = {
  timeout?: (req: Request, seconds: number) => void;
};

export function openSse(
  c: Context,
  key: StreamKey,
  channels: SseChannel[],
  onOpen: (stream: SSEStreamingApi) => Promise<void> | void,
) {
  // Disable Bun's default idle timeout for long-lived SSE.
  const server = (c.env as { server?: BunServer } | undefined)?.server;
  server?.timeout?.(c.req.raw, 0);

  return streamSSE(c, async (stream) => {
    const connectStart = performance.now();
    const channel = channels.join(",");
    const path = `${c.req.method} ${c.req.path}`;
    instrumentFirstPatch(stream, connectStart, (ms) => {
      record("sse.initial", ms, { channel, key, path }, "sse:initial");
    });

    let set = userStreams.get(key);
    if (!set) {
      set = new Set();
      userStreams.set(key, set);
    }

    const tracked: TrackedStream = {
      stream,
      channels: new Set(channels),
    };
    set.add(tracked);

    await new Promise<void>((resolve) => {
      stream.onAbort(() => {
        set?.delete(tracked);
        if (set && set.size === 0) {
          userStreams.delete(key);
        }
        resolve();
      });

      void Promise.resolve(onOpen(stream)).catch(() => {
        resolve();
      });
    });
  });
}
