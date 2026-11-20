import { join } from "node:path";
import type { Context } from "hono";
import { parseAccept } from "hono/utils/accept";
import { isStaticAssetPath } from "./static-paths";

const PRECOMPRESSED_DIR = join(import.meta.dir, "../../public/precompressed");

export type PrecompressedAssetKey =
  | "styles.css"
  | "datastar.js"
  | "theme.js"
  | "popover.min.js"
  | "placeholder.svg"
  | "sse-router.js";

function selectPrecompressedEncoding(
  acceptEncoding: string | undefined,
): "br" | "gzip" | undefined {
  if (!acceptEncoding) return undefined;
  const accepts = parseAccept(acceptEncoding);
  const br = accepts.find((a) => a.type.toLowerCase() === "br");
  const gzip = accepts.find((a) => a.type.toLowerCase() === "gzip");
  if (br && br.q > 0) return "br";
  if (gzip && gzip.q > 0) return "gzip";
  const wildcard = accepts.find((a) => a.type === "*");
  if (wildcard && wildcard.q > 0) return "br";
  return undefined;
}

function sidecarPath(assetKey: PrecompressedAssetKey, encoding: "br" | "gzip"): string {
  const ext = encoding === "br" ? "br" : "gz";
  return join(PRECOMPRESSED_DIR, `${assetKey}.${ext}`);
}

function sidecarExists(path: string): boolean {
  try {
    return Bun.file(path).size > 0;
  } catch {
    return false;
  }
}

function notModified(c: Context, cacheControl: string, etag?: string): Response {
  c.header("Cache-Control", cacheControl);
  if (etag) c.header("ETag", etag);
  return c.body(null, 304);
}

/**
 * Serve build-time compressed bytes when a sidecar exists, else raw/disk bytes.
 */
export async function servePrecompressed(
  c: Context,
  assetKey: PrecompressedAssetKey,
  opts: {
    contentType: string;
    cacheControl: string;
    etag?: string;
    rawBody?: Uint8Array;
  },
): Promise<Response | undefined> {
  if (opts.etag && c.req.header("If-None-Match") === opts.etag) {
    return notModified(c, opts.cacheControl, opts.etag);
  }

  // Runtime bodies (e.g. minified styles.css) must win over build-time sidecars —
  // otherwise ETag tracks the fresh file while clients still get stale .br/.gz bytes.
  if (opts.rawBody) {
    c.header("Content-Type", opts.contentType);
    c.header("Cache-Control", opts.cacheControl);
    if (opts.etag) c.header("ETag", opts.etag);
    const body = new Uint8Array(opts.rawBody.byteLength);
    body.set(opts.rawBody);
    return c.body(body);
  }

  const encoding = selectPrecompressedEncoding(c.req.header("Accept-Encoding"));
  if (encoding) {
    const sidecar = sidecarPath(assetKey, encoding);
    if (sidecarExists(sidecar)) {
      c.header("Content-Type", opts.contentType);
      c.header("Cache-Control", opts.cacheControl);
      c.header("Content-Encoding", encoding === "br" ? "br" : "gzip");
      c.header("Vary", "Accept-Encoding");
      if (opts.etag) c.header("ETag", opts.etag);
      return c.body(Bun.file(sidecar));
    }
  }

  const diskPath = join(import.meta.dir, "../../public", assetKey);
  if (!sidecarExists(diskPath)) return undefined;

  c.header("Content-Type", opts.contentType);
  c.header("Cache-Control", opts.cacheControl);
  return c.body(Bun.file(diskPath));
}

/** Skip runtime CompressionStream for bundled static (often pre-encoded). */
export function shouldSkipCompressForPath(path: string): boolean {
  return isStaticAssetPath(path);
}
