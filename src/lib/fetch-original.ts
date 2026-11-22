import { unlinkSync } from "node:fs";
import { join } from "node:path";
import { getImageSourceUrl } from "./image-sources";
import { ensureDataDirs, ORIGINALS_DIR } from "./paths";

const hydrateInFlight = new Map<string, Promise<boolean>>();

export function originalFileReady(key: string): boolean {
  const dest = join(ORIGINALS_DIR, key);
  try {
    return Bun.file(dest).size > 0;
  } catch {
    return false;
  }
}

export async function fetchOriginalToDisk(key: string, url: string): Promise<void> {
  ensureDataDirs();
  const dest = join(ORIGINALS_DIR, key);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const tmp = `${dest}.tmp`;
  await Bun.write(tmp, bytes);
  await Bun.write(dest, Bun.file(tmp));
  try {
    unlinkSync(tmp);
  } catch {
    // ignore
  }
}

/** Download a missing original from `image_sources` when the DB points at a local key. */
export async function hydrateOriginalIfNeeded(key: string): Promise<boolean> {
  if (originalFileReady(key)) return true;

  const existing = hydrateInFlight.get(key);
  if (existing) return existing;

  const work = (async () => {
    const url = getImageSourceUrl(key);
    if (!url) return false;
    try {
      await fetchOriginalToDisk(key, url);
      return originalFileReady(key);
    } catch {
      return false;
    }
  })().finally(() => {
    hydrateInFlight.delete(key);
  });

  hydrateInFlight.set(key, work);
  return work;
}
