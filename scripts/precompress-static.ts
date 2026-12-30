import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { assetBytes, PUBLIC, SIDECAR_ASSETS } from "./assets.ts";

export function precompress(outputDir: string): void {
  mkdirSync(outputDir, { recursive: true });
  for (const name of SIDECAR_ASSETS) {
    const body = assetBytes(name, "sidecar");
    const brotli = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
    writeFileSync(join(outputDir, `${name}.br`), brotli);
    writeFileSync(join(outputDir, `${name}.gz`), gzipSync(body, { level: 6 }));
    console.log(`[precompress] ${name} raw=${body.byteLength}`);
  }
}

if (import.meta.main) precompress(join(PUBLIC, "precompressed"));
