import { join } from "node:path";
import { transform } from "lightningcss";
import { ensurePrecompressedDir, writeStaticSidecars } from "../src/lib/static-sidecars";

const ROOT = join(import.meta.dir, "..");
const PUBLIC = join(ROOT, "public");
const STYLES_PATH = join(PUBLIC, "styles.css");

const RAW_ASSETS = [
  "datastar.js",
  "datastar-persist-scroll.js",
  "datastar-intl.js",
  "theme.js",
  "popover.min.js",
  "placeholder.svg",
  "favicon.svg",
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

await ensurePrecompressedDir();

const styles = await minifiedStyles();
await writeStaticSidecars("styles.css", styles);
console.log(`[precompress] styles.css raw=${styles.byteLength}`);

for (const name of RAW_ASSETS) {
  const body = new Uint8Array(await Bun.file(join(PUBLIC, name)).arrayBuffer());
  await writeStaticSidecars(name, body);
  console.log(`[precompress] ${name} raw=${body.byteLength}`);
}
