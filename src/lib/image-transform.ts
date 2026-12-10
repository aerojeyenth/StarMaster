import { readdirSync, statSync } from "node:fs";
import { rename } from "node:fs/promises";
import { join } from "node:path";
import { ensureDataDirs, ensureImageCacheDir, IMAGE_CACHE_DIR, ORIGINALS_DIR } from "./paths";

const KEY_RE = /^[a-f0-9]{16}\.jpg$/;

export const ALLOWED_WIDTHS = [40, 48, 96, 128, 256, 512] as const;
export type AllowedWidth = (typeof ALLOWED_WIDTHS)[number];

/** Qualities referenced in catalog/cart/product templates. */
export const WARM_QUALITIES = [65, 80] as const;

export function isValidImageKey(key: string | null | undefined): key is string {
  return typeof key === "string" && KEY_RE.test(key);
}

export function snapWidth(raw: number | undefined): AllowedWidth {
  if (!raw || Number.isNaN(raw)) return 48;
  let best: AllowedWidth = ALLOWED_WIDTHS[0];
  for (const w of ALLOWED_WIDTHS) {
    if (Math.abs(w - raw) < Math.abs(best - raw)) best = w;
  }
  return best;
}

export function clampQuality(raw: number | undefined): number {
  if (!raw || Number.isNaN(raw)) return 65;
  return Math.min(90, Math.max(40, Math.round(raw)));
}

/** Snap to a warmed quality so CDN object keys always exist in R2. */
export function snapQuality(raw: number | undefined): (typeof WARM_QUALITIES)[number] {
  const q = clampQuality(raw);
  let best: (typeof WARM_QUALITIES)[number] = WARM_QUALITIES[0];
  for (const candidate of WARM_QUALITIES) {
    if (Math.abs(candidate - q) < Math.abs(best - q)) best = candidate;
  }
  return best;
}

const CACHE_NAME_RE = /^[a-f0-9]{16}\.jpg-w\d+-q\d+\.webp$/;

export function imageCacheName(key: string, width: AllowedWidth, quality: number): string {
  return `${key}-w${width}-q${quality}.webp`;
}

export function isValidWebpCacheName(name: string): boolean {
  return CACHE_NAME_RE.test(name);
}

export async function transformOriginal(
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

export function listLocalImageKeys(): string[] {
  ensureDataDirs();
  try {
    return readdirSync(ORIGINALS_DIR).filter((name) => isValidImageKey(name));
  } catch {
    return [];
  }
}

function cacheEntryExists(cachePath: string): boolean {
  try {
    const st = statSync(cachePath);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

export type WarmImageCacheResult = {
  keys: number;
  generated: number;
  skipped: number;
  failed: number;
};

/** How many expected WebP variants are missing under IMAGE_CACHE_DIR. */
export function imageCacheMissingCount(): { keys: number; missing: number } {
  ensureDataDirs();
  ensureImageCacheDir();
  const keys = listLocalImageKeys();
  let missing = 0;
  for (const key of keys) {
    for (const width of ALLOWED_WIDTHS) {
      for (const quality of WARM_QUALITIES) {
        const cachePath = join(IMAGE_CACHE_DIR, imageCacheName(key, width, quality));
        if (!cacheEntryExists(cachePath)) missing++;
      }
    }
  }
  return { keys: keys.length, missing };
}

export function isImageCacheComplete(): boolean {
  const { keys, missing } = imageCacheMissingCount();
  if (keys === 0) return true;
  return missing === 0;
}

export async function warmImageCacheFromDisk(
  onProgress?: (msg: string) => void,
): Promise<WarmImageCacheResult> {
  ensureDataDirs();
  ensureImageCacheDir();
  const keys = listLocalImageKeys();
  const log = onProgress ?? (() => {});

  let generated = 0;
  let skipped = 0;
  let failed = 0;
  const total = keys.length * ALLOWED_WIDTHS.length * WARM_QUALITIES.length;
  let done = 0;

  for (const key of keys) {
    for (const width of ALLOWED_WIDTHS) {
      for (const quality of WARM_QUALITIES) {
        const cacheName = imageCacheName(key, width, quality);
        const cachePath = join(IMAGE_CACHE_DIR, cacheName);
        done++;

        if (cacheEntryExists(cachePath)) {
          skipped++;
          if (done % 500 === 0 || done === total) {
            log(`warm progress: ${done}/${total} (generated=${generated}, skipped=${skipped})`);
          }
          continue;
        }

        try {
          const bytes = await transformOriginal(key, width, quality);
          const tmp = `${cachePath}.${process.pid}.${Date.now()}.tmp`;
          await Bun.write(tmp, bytes);
          await rename(tmp, cachePath);
          generated++;
        } catch (err) {
          failed++;
          if (failed <= 5) {
            log(`warm failed: ${cacheName} (${String(err)})`);
          }
        }

        if (done % 500 === 0 || done === total) {
          log(`warm progress: ${done}/${total} (generated=${generated}, skipped=${skipped})`);
        }
      }
    }
  }

  log(
    `warm done — keys=${keys.length}, generated=${generated}, skipped=${skipped}, failed=${failed}`,
  );

  return { keys: keys.length, generated, skipped, failed };
}
