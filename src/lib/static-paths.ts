/** URL paths served as bundled JS/CSS/SVG from `src/index.ts` (not API). */
export const STATIC_ASSET_PATHS = new Set([
  "/critical.css",
  "/styles.css",
  "/architecture.css",
  "/analytics.css",
  "/wishlist.css",
  "/product.css",
  "/order.css",
  "/order-history.css",
  "/catalog-list.css",
  "/datastar.js",
  "/datastar-persist-scroll.js",
  "/datastar-intl.js",
  "/theme.js",
  "/mousedown-nav.js",
  "/popover.min.js",
  "/placeholder.svg",
  "/datastar-rocket-48.png",
  "/og.png",
  "/apple-touch-icon.png",
  "/site.webmanifest",
  "/favicon.svg",
  "/favicon.ico",
  "/analytics-globe.js",
  "/wishlist-board.js",
]);

export function isVendorStaticPath(path: string): boolean {
  return path.startsWith("/vendor/");
}

export function isFontStaticPath(path: string): boolean {
  return /^\/fonts\/[a-z0-9.-]+\.woff2$/i.test(path);
}

export function isStaticAssetPath(path: string): boolean {
  return STATIC_ASSET_PATHS.has(path) || isVendorStaticPath(path) || isFontStaticPath(path);
}

/** On-demand WebP variants from `serveOptimizedImage` (`GET /img/:key`). */
export function isOptimizedImagePath(path: string): boolean {
  return path.startsWith("/img/");
}
