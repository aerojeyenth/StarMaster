import { join } from "node:path";
import { transform } from "lightningcss";
import { MINIFIED_STYLESHEETS } from "../src/lib/minified-styles";
import { ensurePrecompressedDir, writeStaticSidecars } from "../src/lib/static-sidecars";

const ROOT = join(import.meta.dir, "..");
const PUBLIC = join(ROOT, "public");

const RAW_ASSETS = [
  "datastar.js",
  "datastar-persist-scroll.js",
  "datastar-intl.js",
  "theme.js",
  "mousedown-nav.js",
  "popover.min.js",
  "placeholder.svg",
  "favicon.svg",
] as const;

async function minifiedStylesheet(filename: (typeof MINIFIED_STYLESHEETS)[number]): Promise<Uint8Array> {
  const path = join(PUBLIC, filename);
  const raw = new Uint8Array(await Bun.file(path).arrayBuffer());
  if (process.env.STYLES_MINIFY === "0") return raw;
  const result = transform({
    filename,
    code: raw,
    minify: true,
  });
  return result.code;
}

await ensurePrecompressedDir();

for (const filename of MINIFIED_STYLESHEETS) {
  const styles = await minifiedStylesheet(filename);
  await writeStaticSidecars(filename, styles);
  console.log(`[precompress] ${filename} raw=${styles.byteLength}`);
}

for (const name of RAW_ASSETS) {
  const body = new Uint8Array(await Bun.file(join(PUBLIC, name)).arrayBuffer());
  await writeStaticSidecars(name, body);
  console.log(`[precompress] ${name} raw=${body.byteLength}`);
}
