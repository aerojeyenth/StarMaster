import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { transform } from "lightningcss";

const ROOT = join(import.meta.dir, "..");
const PUBLIC = join(ROOT, "public");
const OUT = join(PUBLIC, "precompressed");
const STYLES_PATH = join(PUBLIC, "styles.css");

const RAW_ASSETS = [
  "datastar.js",
  "theme.js",
  "popover.min.js",
  "placeholder.svg",
  "sse-router.js",
] as const;

async function minifiedStyles(): Promise<Uint8Array> {
  const raw = new Uint8Array(await Bun.file(STYLES_PATH).arrayBuffer());
  if (process.env.STYLES_MINIFY === "0") return raw;
  const result = transform({
    filename: "styles.css",
    code: raw,
    minify: true,
  });
  return result.code;
}

function writeSidecars(baseName: string, body: Uint8Array) {
  const br = brotliCompressSync(body, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 4 },
  });
  const gz = gzipSync(body, { level: 6 });
  Bun.write(join(OUT, `${baseName}.br`), br);
  Bun.write(join(OUT, `${baseName}.gz`), gz);
  console.log(
    `[precompress] ${baseName} raw=${body.byteLength} br=${br.byteLength} gz=${gz.byteLength}`,
  );
}

await mkdir(OUT, { recursive: true });

const styles = await minifiedStyles();
writeSidecars("styles.css", styles);

for (const name of RAW_ASSETS) {
  const body = new Uint8Array(await Bun.file(join(PUBLIC, name)).arrayBuffer());
  writeSidecars(name, body);
}
