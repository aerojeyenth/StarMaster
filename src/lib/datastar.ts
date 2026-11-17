import type { Context } from "hono";
import { streamSSE, type SSEStreamingApi } from "hono/streaming";

/** Open SSE writers keyed by authenticated user id. */
export const userStreams = new Map<number, Set<SSEStreamingApi>>();

export function writePatch(stream: SSEStreamingApi, html: string) {
  return stream.writeSSE({
    event: "datastar-patch-elements",
    data: `elements ${html.split("\n").join("\ndata: elements ")}`,
  });
}

export async function pushToUser(userId: number, htmlFragments: string[]) {
  const streams = userStreams.get(userId);
  if (!streams || streams.size === 0) return;

  for (const stream of [...streams]) {
    try {
      for (const html of htmlFragments) {
        await writePatch(stream, html);
      }
    } catch {
      streams.delete(stream);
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
    set.add(stream);

    await new Promise<void>(async (resolve) => {
      stream.onAbort(() => {
        set?.delete(stream);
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
