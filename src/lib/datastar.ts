import type { Context } from "hono";
import { streamSSE, type SSEStreamingApi } from "hono/streaming";

/** Channels a cart SSE connection can subscribe to. */
export type SseChannel = "badge" | "order-cart";

type TrackedStream = {
  stream: SSEStreamingApi;
  channels: Set<SseChannel>;
};

/** Open SSE writers keyed by authenticated user id. */
export const userStreams = new Map<number, Set<TrackedStream>>();

export function writePatch(stream: SSEStreamingApi, html: string) {
  // Hono's writeSSE already prefixes each line with `data: `.
  // Only add Datastar's `elements ` line prefix here — otherwise multiline
  // patches become `data: data: elements ...` and Datastar ignores them.
  const data = html
    .split(/\r\n|\r|\n/)
    .map((line) => `elements ${line}`)
    .join("\n");

  return stream.writeSSE({
    event: "datastar-patch-elements",
    data,
  });
}

export type PatchFragment =
  | string
  | {
      html: string;
      channel: SseChannel;
    };

function normalizeFragment(fragment: PatchFragment): {
  html: string;
  channel: SseChannel;
} {
  // Bare strings default to badge — every page has #cart-badge.
  if (typeof fragment === "string") {
    return { html: fragment, channel: "badge" };
  }
  return fragment;
}

export async function pushToUser(userId: number, htmlFragments: PatchFragment[]) {
  const streams = userStreams.get(userId);
  if (!streams || streams.size === 0) return;

  const patches = htmlFragments.map(normalizeFragment);

  for (const tracked of [...streams]) {
    try {
      for (const patch of patches) {
        if (!tracked.channels.has(patch.channel)) continue;
        await writePatch(tracked.stream, patch.html);
      }
    } catch {
      streams.delete(tracked);
    }
  }

  if (streams.size === 0) {
    userStreams.delete(userId);
  }
}

type BunServer = {
  timeout?: (req: Request, seconds: number) => void;
};

export function openUserSse(
  c: Context,
  userId: number,
  channels: SseChannel[],
  onOpen: (stream: SSEStreamingApi) => Promise<void> | void,
) {
  // Disable Bun's default idle timeout for long-lived SSE.
  const server = (c.env as { server?: BunServer } | undefined)?.server;
  server?.timeout?.(c.req.raw, 0);

  return streamSSE(c, async (stream) => {
    let set = userStreams.get(userId);
    if (!set) {
      set = new Set();
      userStreams.set(userId, set);
    }

    const tracked: TrackedStream = {
      stream,
      channels: new Set(channels),
    };
    set.add(tracked);

    await new Promise<void>(async (resolve) => {
      stream.onAbort(() => {
        set?.delete(tracked);
        if (set && set.size === 0) {
          userStreams.delete(userId);
        }
        resolve();
      });

      try {
        await onOpen(stream);
      } catch {
        resolve();
      }
    });
  });
}
