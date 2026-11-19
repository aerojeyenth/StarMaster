import { statSync } from "node:fs";
import { rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { ensureDataDirs, IMAGE_CACHE_DIR, ORIGINALS_DIR } from "./paths";

const KEY_RE = /^[a-f0-9]{16}\.jpg$/;
const BLOB_HOST_RE = /^(?:[a-z0-9-]+\.)*public\.blob\.vercel-storage\.com$/i;
const ALLOWED_WIDTHS = [40, 48, 96, 128, 256, 512] as const;
type AllowedWidth = (typeof ALLOWED_WIDTHS)[number];

const inFlight = new Map<string, Promise<Uint8Array>>();

export function isValidImageKey(key: string | null | undefined): key is string {
  return typeof key === "string" && KEY_RE.test(key);
}

function snapWidth(raw: number | undefined): AllowedWidth {
  if (!raw || Number.isNaN(raw)) return 48;
  let best: AllowedWidth = ALLOWED_WIDTHS[0];
  for (const w of ALLOWED_WIDTHS) {
    if (Math.abs(w - raw) < Math.abs(best - raw)) best = w;
  }
  return best;
}

function clampQuality(raw: number | undefined): number {
  if (!raw || Number.isNaN(raw)) return 65;
  return Math.min(90, Math.max(40, Math.round(raw)));
}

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

async function transformOriginal(
  key: string,
  width: AllowedWidth,
  quality: number,
): Promise<Uint8Array> {
  ensureDataDirs();
  const originalPath = join(ORIGINALS_DIR, key);
  const original = Bun.file(originalPath);

  if (!(await original.exists())) {
    throw new Error(`missing original: ${key}`);
  }

  return new Bun.Image(original, { maxPixels: 4096 * 4096 })
    .resize(width, width, { fit: "inside", withoutEnlargement: true })
    .webp({ quality })
    .bytes();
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
