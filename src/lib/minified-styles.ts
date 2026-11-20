import { stat } from "node:fs/promises";
import { join } from "node:path";
import { transform } from "lightningcss";
import { writeStaticSidecars } from "./static-sidecars";

/** Set `STYLES_MINIFY=0` to serve raw `public/styles.css` (e.g. debugging in Network tab). */
const STYLES_PATH = join(import.meta.dir, "../../public/styles.css");

type StylesCache = {
  mtimeMs: number;
  body: Uint8Array;
  etag: string;
};

let cache: StylesCache | undefined;

function etagFor(body: Uint8Array, mtimeMs: number): string {
  const digest = Bun.hash(body).toString(16);
  return `W/"${mtimeMs}-${body.length}-${digest}"`;
}

async function rawStylesBytes(): Promise<{ body: Uint8Array; mtimeMs: number }> {
  const file = Bun.file(STYLES_PATH);
  const { mtimeMs } = await stat(STYLES_PATH);
  const body = new Uint8Array(await file.arrayBuffer());
  return { body, mtimeMs };
}

async function rebuildCache(): Promise<void> {
  const { body: raw, mtimeMs } = await rawStylesBytes();

  if (process.env.STYLES_MINIFY === "0") {
    cache = { mtimeMs, body: raw, etag: etagFor(raw, mtimeMs) };
    await writeStaticSidecars("styles.css", raw);
    return;
  }

  try {
    const result = transform({
      filename: "styles.css",
      code: raw,
      minify: true,
    });
    for (const warning of result.warnings) {
      console.warn(`[styles.css] ${warning.message}`);
    }
    cache = { mtimeMs, body: result.code, etag: etagFor(result.code, mtimeMs) };
    await writeStaticSidecars("styles.css", result.code);
  } catch (error) {
    console.error("[styles.css] minify failed, serving raw:", error);
    cache = { mtimeMs, body: raw, etag: etagFor(raw, mtimeMs) };
    await writeStaticSidecars("styles.css", raw);
  }
}

export async function getMinifiedStylesCss(): Promise<{
  body: Uint8Array<ArrayBuffer>;
  etag: string;
}> {
  const { mtimeMs } = await stat(STYLES_PATH);
  if (!cache || cache.mtimeMs !== mtimeMs) {
    await rebuildCache();
  }
  const hit = cache;
  if (!hit) {
    throw new Error("styles cache missing after rebuild");
  }
  // Copy so Hono's body() gets a Uint8Array backed by a plain ArrayBuffer.
  const body = new Uint8Array(hit.body.byteLength);
  body.set(hit.body);
  return { body, etag: hit.etag };
}
