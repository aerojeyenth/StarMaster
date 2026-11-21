import type { Context } from "hono";
import { type SSEStreamingApi, streamSSE } from "hono/streaming";
import { record } from "./perf";

/** Channels on the body live SSE connection. */
export type SseChannel = "badge" | "order-cart" | "nav";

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

export type PatchElementsMode = "outer" | "replace" | "inner" | "remove";

export type WritePatchOptions = {
  mode?: PatchElementsMode;
  selector?: string;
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
  const lines: string[] = [];
  if (options?.selector) {
    lines.push(`selector ${options.selector}`);
  }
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

export type PatchFragment =
  | string
  | {
      html: string;
      channel: SseChannel;
      mode?: PatchElementsMode;
      selector?: string;
    };

function normalizeFragment(fragment: PatchFragment): {
  html: string;
  channel: SseChannel;
  mode?: PatchElementsMode;
  selector?: string;
} {
  if (typeof fragment === "string") {
    return { html: fragment, channel: "badge" };
  }
  return fragment;
}

async function writeFragment(stream: SSEStreamingApi, fragment: PatchFragment) {
  const patch = normalizeFragment(fragment);
  await writePatch(stream, patch.html, { mode: patch.mode, selector: patch.selector });
}

/** One-shot SSE response that patches elements (and optional signals), then closes. */
export function sseElementPatches(
  c: Context,
  htmlFragments: PatchFragment[],
  signals?: Record<string, unknown>,
) {
  return streamSSE(c, async (stream) => {
    const connectStart = performance.now();
    const path = `${c.req.method} ${c.req.path}`;
    instrumentFirstPatch(stream, connectStart, (ms) => {
      record("sse.oneshot", ms, { path }, "sse:oneshot");
    });
    for (const fragment of htmlFragments) {
      await writeFragment(stream, fragment);
    }
    if (signals) {
      await writeSignals(stream, signals);
    }
  });
}

export function hasActiveStream(key: StreamKey): boolean {
  const streams = userStreams.get(key);
  return streams != null && streams.size > 0;
}

export async function pushToStreams(
  key: StreamKey,
  htmlFragments: PatchFragment[],
  signals?: Record<string, unknown>,
) {
  const streams = userStreams.get(key);
  if (!streams || streams.size === 0) return false;

  const patches = htmlFragments.map(normalizeFragment);

  for (const tracked of [...streams]) {
    try {
      for (const patch of patches) {
        if (!tracked.channels.has(patch.channel)) continue;
        await writePatch(tracked.stream, patch.html, {
          mode: patch.mode,
          selector: patch.selector,
        });
      }
      if (signals) {
        await writeSignals(tracked.stream, signals);
      }
    } catch {
      streams.delete(tracked);
    }
  }

  if (streams.size === 0) {
    userStreams.delete(key);
  }
  return true;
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
