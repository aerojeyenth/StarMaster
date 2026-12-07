import { stat } from "node:fs/promises";
import { join } from "node:path";
import { transform } from "lightningcss";
import { writeStaticSidecars } from "./static-sidecars";

/** Set `STYLES_MINIFY=0` to serve raw public CSS (e.g. debugging in Network tab). */
export const MINIFIED_STYLESHEETS = [
  "critical.css",
  "styles.css",
  "architecture.css",
  "analytics.css",
  "wishlist.css",
  "product.css",
  "order.css",
  "order-history.css",
  "catalog-list.css",
] as const;

export type MinifiedStylesheet = (typeof MINIFIED_STYLESHEETS)[number];

const PUBLIC_DIR = join(import.meta.dir, "../../public");
const textDecoder = new TextDecoder();

type StylesCache = {
  mtimeMs: number;
  body: Uint8Array;
  etag: string;
};

const caches = new Map<MinifiedStylesheet, StylesCache>();

function stylesheetPath(file: MinifiedStylesheet): string {
  return join(PUBLIC_DIR, file);
}

function finalizeCssBody(
  file: MinifiedStylesheet,
  code: Uint8Array,
  mtimeMs: number,
): StylesCache {
  return { mtimeMs, body: code, etag: etagFor(code, mtimeMs) };
}

function etagFor(body: Uint8Array, mtimeMs: number): string {
  const digest = Bun.hash(body).toString(16);
  return `W/"${mtimeMs}-${body.length}-${digest}"`;
}

async function rawStylesBytes(
  file: MinifiedStylesheet,
): Promise<{ body: Uint8Array; mtimeMs: number }> {
  const path = stylesheetPath(file);
  const fileHandle = Bun.file(path);
  const { mtimeMs } = await stat(path);
  const body = new Uint8Array(await fileHandle.arrayBuffer());
  return { body, mtimeMs };
}

async function rebuildCache(file: MinifiedStylesheet): Promise<void> {
  const { body: raw, mtimeMs } = await rawStylesBytes(file);

  if (process.env.STYLES_MINIFY === "0") {
    const next = finalizeCssBody(file, raw, mtimeMs);
    caches.set(file, next);
    await writeStaticSidecars(file, next.body);
    return;
  }

  try {
    const result = transform({
      filename: file,
      code: raw,
      minify: true,
    });
    for (const warning of result.warnings) {
      console.warn(`[${file}] ${warning.message}`);
    }
    const next = finalizeCssBody(file, result.code, mtimeMs);
    caches.set(file, next);
    await writeStaticSidecars(file, next.body);
  } catch (error) {
    console.error(`[${file}] minify failed, serving raw:`, error);
    const next = finalizeCssBody(file, raw, mtimeMs);
    caches.set(file, next);
    await writeStaticSidecars(file, next.body);
  }
}

export async function getMinifiedStylesCss(
  file: MinifiedStylesheet = "styles.css",
): Promise<{
  body: Uint8Array<ArrayBuffer>;
  etag: string;
}> {
  const path = stylesheetPath(file);
  const { mtimeMs } = await stat(path);
  const cached = caches.get(file);
  if (!cached || cached.mtimeMs !== mtimeMs) {
    await rebuildCache(file);
  }
  const hit = caches.get(file);
  if (!hit) {
    throw new Error(`${file} cache missing after rebuild`);
  }
  // Copy so Hono's body() gets a Uint8Array backed by a plain ArrayBuffer.
  const body = new Uint8Array(hit.body.byteLength);
  body.set(hit.body);
  return { body, etag: hit.etag };
}

/** Warm minified CSS caches (especially critical CSS for HTML inlining). */
export async function warmMinifiedStyles(): Promise<void> {
  await Promise.all(MINIFIED_STYLESHEETS.map((file) => getMinifiedStylesCss(file)));
}

/**
 * Sync accessor for inlined CSS text; empty until `warmMinifiedStyles` / first rebuild.
 * Used for critical CSS and page-specific sheets inlined into HTML.
 */
export function getStylesheetText(file: MinifiedStylesheet): string {
  const hit = caches.get(file);
  return hit ? textDecoder.decode(hit.body) : "";
}

/** Sync accessor for inlined critical CSS; empty until `warmMinifiedStyles` / first rebuild. */
export function getCriticalCssText(): string {
  return getStylesheetText("critical.css");
}
