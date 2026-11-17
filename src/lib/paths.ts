import { mkdirSync } from "node:fs";
import { join } from "node:path";

const dataRoot = process.env.DATA_DIR ?? "./data";

export const ORIGINALS_DIR =
  process.env.ORIGINALS_DIR ?? join(dataRoot, "originals");
export const IMAGE_CACHE_DIR =
  process.env.IMAGE_CACHE_DIR ?? join(dataRoot, "img-cache");

export function ensureDataDirs() {
  mkdirSync(ORIGINALS_DIR, { recursive: true });
  mkdirSync(IMAGE_CACHE_DIR, { recursive: true });
}
