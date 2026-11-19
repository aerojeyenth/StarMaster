import type { MiddlewareHandler } from "hono";
import { COMPRESSIBLE_CONTENT_TYPE_REGEX } from "hono/compress";
import { parseAccept } from "hono/utils/accept";
import { shouldSkipCompressForPath } from "./precompressed";

/**
 * Bun CompressionStream format names differ from HTTP Content-Encoding for
 * Brotli (`brotli` vs `br`). Prefer br (best ratio) → zstd (fast) → gzip.
 */
const ENCODINGS = [
  { http: "br", stream: "brotli", level: 4 },
  { http: "zstd", stream: "zstd", level: 3 },
  { http: "gzip", stream: "gzip", level: 6 },
] as const;

type HttpEncoding = (typeof ENCODINGS)[number]["http"];

const cacheControlNoTransformRegExp = /(?:^|,)\s*?no-transform\s*?(?:,|$)/i;
const varyAcceptEncodingRegExp = /(?:^|,)\s*accept-encoding\s*(?:,|$)/i;

function selectEncoding(header: string | undefined): (typeof ENCODINGS)[number] | undefined {
  if (header === undefined) return;
  const accepts = parseAccept(header);
  const wildcardQ = accepts.find((a) => a.type === "*")?.q;
  let best: { encoding: (typeof ENCODINGS)[number]; q: number } | undefined;

  for (const encoding of ENCODINGS) {
    const explicit = accepts.find((a) => a.type.toLowerCase() === encoding.http);
    const q = explicit ? explicit.q : (wildcardQ ?? 0);
    if (q === 1) return encoding;
    if (q > 0 && (!best || q > best.q)) {
      best = { encoding, q };
    }
  }

  return best?.encoding;
}

function shouldTransform(res: Response): boolean {
  const cacheControl = res.headers.get("Cache-Control");
  return !cacheControl || !cacheControlNoTransformRegExp.test(cacheControl);
}

export type BunCompressOptions = {
  /** Minimum body size in bytes before compressing. Default 1024. */
  threshold?: number;
};

/**
 * Response compression for Bun: Brotli, zstd, and gzip via CompressionStream.
 * Skips SSE (chunked + text/event-stream), images, and already-encoded bodies.
 */
export function bunCompress(options?: BunCompressOptions): MiddlewareHandler {
  const threshold = options?.threshold ?? 1024;

  return async function bunCompressMiddleware(ctx, next) {
    await next();

    if (shouldSkipCompressForPath(ctx.req.path) || ctx.res.headers.has("Content-Encoding")) {
      return;
    }

    const contentLength = ctx.res.headers.get("Content-Length");
    const contentType = ctx.res.headers.get("Content-Type");

    if (
      ctx.res.status === 206 ||
      ctx.res.headers.has("Content-Encoding") ||
      ctx.res.headers.has("Transfer-Encoding") ||
      ctx.req.method === "HEAD" ||
      (contentLength && Number(contentLength) < threshold) ||
      !contentType ||
      !COMPRESSIBLE_CONTENT_TYPE_REGEX.test(contentType) ||
      !shouldTransform(ctx.res) ||
      !ctx.res.body
    ) {
      return;
    }

    const current = ctx.res.headers.get("Vary");
    if (current !== "*" && !(current && varyAcceptEncodingRegExp.test(current))) {
      ctx.header("Vary", current ? `${current}, Accept-Encoding` : "Accept-Encoding");
    }

    const encoding = selectEncoding(ctx.req.header("Accept-Encoding"));
    if (!encoding) return;

    // DOM lib typings omit Bun's format names + `level`; runtime supports both.
    const Compression = CompressionStream as unknown as {
      new (format: string, strategy?: { level?: number }): CompressionStream;
    };
    const stream = new Compression(encoding.stream, { level: encoding.level });
    ctx.res = new Response(ctx.res.body.pipeThrough(stream), ctx.res);
    ctx.res.headers.delete("Content-Length");
    ctx.res.headers.set("Content-Encoding", encoding.http as HttpEncoding);

    const etag = ctx.res.headers.get("ETag");
    if (etag && !etag.startsWith("W/")) {
      ctx.res.headers.set("ETag", `W/${etag}`);
    }
  };
}
