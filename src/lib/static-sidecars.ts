import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const PRECOMPRESSED_DIR = join(import.meta.dir, "../../public/precompressed");

export function precompressedDir(): string {
  return PRECOMPRESSED_DIR;
}

export async function ensurePrecompressedDir(): Promise<void> {
  await mkdir(PRECOMPRESSED_DIR, { recursive: true });
}

/** Write `.br` / `.gz` sidecars next to build-time precompressed assets. */
export async function writeStaticSidecars(assetKey: string, body: Uint8Array): Promise<void> {
  await ensurePrecompressedDir();
  const br = brotliCompressSync(body, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 4 },
  });
  const gz = gzipSync(body, { level: 6 });
  await Bun.write(join(PRECOMPRESSED_DIR, `${assetKey}.br`), br);
  await Bun.write(join(PRECOMPRESSED_DIR, `${assetKey}.gz`), gz);
}
