import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { transform } from "lightningcss";

export const ROOT = join(import.meta.dirname, "..");
export const PUBLIC = join(ROOT, "public");
export const IMAGE_CACHE_DIR =
  process.env.IMAGE_CACHE_DIR ?? join(process.env.DATA_DIR ?? "./data", "img-cache");

// Keep in step with the ?v= suffix on stylesheet links in Blood templates.
export const STYLES_CACHE_VERSION = "83";
export const MINIFIED_STYLESHEETS = [
  "critical.css",
  "styles.css",
  "architecture.css",
  "analytics.css",
  "wishlist.css",
  "product.css",
  "order.css",
  "order-history.css",
  "catalog-list.css",
] as const;

export const SIDECAR_ASSETS = [
  ...MINIFIED_STYLESHEETS,
  "datastar.js",
  "datastar-intl.js",
  "theme.js",
  "mousedown-nav.js",
  "popover.min.js",
  "placeholder.svg",
  "favicon.svg",
];

const CDN_ASSETS = [
  ...SIDECAR_ASSETS,
  "analytics-globe.js",
  "wishlist-board.js",
  "datastar-rocket-48.png",
  "vendor/cobe.mjs",
  "vendor/sortable.min.js",
];

const CONTENT_TYPES: Record<string, string> = {
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

export function contentTypeFor(name: string): string {
  return CONTENT_TYPES[extname(name)] ?? "application/octet-stream";
}

export function isValidWebpCacheName(name: string): boolean {
  return /^[a-f0-9]{16}\.jpg-w\d+-q\d+\.webp$/.test(name);
}

export function cdnAssets(publicDir = PUBLIC): string[] {
  let fonts: string[] = [];
  try {
    fonts = readdirSync(join(publicDir, "fonts"))
      .filter((name) => name.endsWith(".woff2"))
      .map((name) => `fonts/${name}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return [...CDN_ASSETS, ...fonts];
}

export function staticKeys(name: string): string[] {
  // Relative imports resolve under static/; older absolute /vendor/ imports still need the alias.
  return name.startsWith("vendor/") ? [`static/${name}`, name] : [`static/${name}`];
}

export function assetBytes(filename: string, target: "cdn" | "sidecar"): Uint8Array {
  const raw = readFileSync(join(PUBLIC, filename));
  if (filename.endsWith(".css") && process.env.STYLES_MINIFY !== "0") {
    const result = transform({ filename, code: raw, minify: true });
    for (const warning of result.warnings) console.warn(`[${filename}] ${warning.message}`);
    return result.code;
  }
  // Do not alter same-origin scripts. R2 doesn't host the source maps.
  if (
    target === "cdn" &&
    (filename.endsWith(".mjs") || (filename.endsWith(".js") && !filename.startsWith("vendor/")))
  ) {
    return Buffer.from(raw.toString("utf8").replace(/\n?\/\/# sourceMappingURL=\S+\s*$/m, ""));
  }
  return raw;
}
