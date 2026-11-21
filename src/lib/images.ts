import { statSync } from "node:fs";
import { rename } from "node:fs/promises";
import { join } from "node:path";
import { hydrateOriginalIfNeeded } from "./fetch-original";
import { clampQuality, isValidImageKey, snapWidth, transformOriginal } from "./image-transform";
import { ensureDataDirs, IMAGE_CACHE_DIR } from "./paths";

const BLOB_HOST_RE = /^(?:[a-z0-9-]+\.)*public\.blob\.vercel-storage\.com$/i;

const inFlight = new Map<string, Promise<Uint8Array>>();

export { isValidImageKey } from "./image-transform";

/** Public NextFaster blob URL stored before any local mirror. */
function remoteBlobUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    if (!BLOB_HOST_RE.test(url.hostname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Build an optimized image URL. Ready for IMAGE_CDN_BASE_URL override. */
export function imgSrc(
  imageKey: string | null | undefined,
  opts: { width: number; quality?: number } = { width: 48 },
): string {
  if (!isValidImageKey(imageKey)) {
    // The dump stores https blob URLs. Render those until a local key exists.
    return remoteBlobUrl(imageKey) ?? "/placeholder.svg";
  }

  const width = snapWidth(opts.width);
  const quality = clampQuality(opts.quality);

  const cdn = process.env.IMAGE_CDN_BASE_URL?.replace(/\/$/, "");
  if (cdn) {
    return `${cdn}/${imageKey}?w=${width}&q=${quality}`;
  }

  return `/img/${imageKey}?w=${width}&q=${quality}`;
}

export async function serveOptimizedImage(
  key: string,
  widthRaw?: string,
  qualityRaw?: string,
): Promise<Response> {
  if (!isValidImageKey(key)) {
    return new Response("Not Found", { status: 404 });
  }

  ensureDataDirs();

  const width = snapWidth(widthRaw ? Number(widthRaw) : undefined);
  const quality = clampQuality(qualityRaw ? Number(qualityRaw) : undefined);
  const cacheName = `${key}-w${width}-q${quality}.webp`;
  const cachePath = join(IMAGE_CACHE_DIR, cacheName);

  try {
    const st = statSync(cachePath);
    if (st.isFile() && st.size > 0) {
      return new Response(Bun.file(cachePath), {
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }
  } catch {
    // Cache miss — generate below.
  }

  const flightKey = cacheName;
  let promise = inFlight.get(flightKey);
  if (!promise) {
    promise = (async () => {
      const hydrated = await hydrateOriginalIfNeeded(key);
      if (!hydrated) {
        throw new Error(`missing original: ${key}`);
      }
      const bytes = await transformOriginal(key, width, quality);
      const tmp = `${cachePath}.${process.pid}.${Date.now()}.tmp`;
      await Bun.write(tmp, bytes);
      await rename(tmp, cachePath);
      return bytes;
    })().finally(() => {
      inFlight.delete(flightKey);
    });
    inFlight.set(flightKey, promise);
  }

  try {
    const bytes = await promise;
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return Response.redirect("/placeholder.svg", 302);
  }
}

export const PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="#f3f4f6"/>
  <text x="64" y="68" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" fill="#9ca3af">No image</text>
</svg>`;
