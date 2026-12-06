import { join } from "node:path";
import type { Context } from "hono";
import { parseAccept } from "hono/utils/accept";
import { isStaticAssetPath } from "./static-paths";

const PRECOMPRESSED_DIR = join(import.meta.dir, "../../public/precompressed");

export type PrecompressedAssetKey =
  | "analytics-globe.js"
  | "critical.css"
  | "styles.css"
  | "architecture.css"
  | "analytics.css"
  | "wishlist.css"
  | "product.css"
  | "order.css"
  | "order-history.css"
  | "catalog-list.css"
  | "datastar.js"
  | "datastar-persist-scroll.js"
  | "datastar-intl.js"
  | "theme.js"
  | "mousedown-nav.js"
  | "popover.min.js"
  | "placeholder.svg"
  | "favicon.svg";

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

type PrecompressedOpts = {
  contentType: string;
  cacheControl: string;
  etag?: string;
  /** Uncompressed bytes when sidecars are synced at runtime (e.g. minified styles.css). */
  rawBody?: Uint8Array;
};

function setAssetHeaders(c: Context, opts: PrecompressedOpts, encoding?: "br" | "gzip"): void {
  c.header("Content-Type", opts.contentType);
  c.header("Cache-Control", opts.cacheControl);
  if (opts.etag) c.header("ETag", opts.etag);
  if (encoding) {
    c.header("Content-Encoding", encoding === "br" ? "br" : "gzip");
    c.header("Vary", "Accept-Encoding");
  }
}

function tryServeSidecar(
  c: Context,
  assetKey: PrecompressedAssetKey,
  opts: PrecompressedOpts,
  encoding: "br" | "gzip",
): Response | undefined {
  const sidecar = sidecarPath(assetKey, encoding);
  if (!sidecarExists(sidecar)) return undefined;
  setAssetHeaders(c, opts, encoding);
  return c.body(Bun.file(sidecar));
}

/**
 * Serve build-time or runtime-synced compressed bytes when a sidecar exists, else raw/disk bytes.
 */
export async function servePrecompressed(
  c: Context,
  assetKey: PrecompressedAssetKey,
  opts: PrecompressedOpts,
): Promise<Response | undefined> {
  if (opts.etag && c.req.header("If-None-Match") === opts.etag) {
    return notModified(c, opts.cacheControl, opts.etag);
  }

  const encoding = selectPrecompressedEncoding(c.req.header("Accept-Encoding"));
  if (encoding) {
    const encoded = tryServeSidecar(c, assetKey, opts, encoding);
    if (encoded) return encoded;
  }

  if (opts.rawBody) {
    setAssetHeaders(c, opts);
    const body = new Uint8Array(opts.rawBody.byteLength);
    body.set(opts.rawBody);
    return c.body(body);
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
