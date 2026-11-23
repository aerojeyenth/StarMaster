/** URL paths served as bundled JS/CSS/SVG from `src/index.ts` (not API). */
export const STATIC_ASSET_PATHS = new Set([
  "/styles.css",
  "/datastar.js",
  "/datastar-persist-scroll.js",
  "/theme.js",
  "/popover.min.js",
  "/placeholder.svg",
  "/analytics-globe.js",
]);

export function isVendorStaticPath(path: string): boolean {
  return path.startsWith("/vendor/");
}

export function isStaticAssetPath(path: string): boolean {
  return STATIC_ASSET_PATHS.has(path) || isVendorStaticPath(path);
}

/** On-demand WebP variants from `serveOptimizedImage` (`GET /img/:key`). */
export function isOptimizedImagePath(path: string): boolean {
  return path.startsWith("/img/");
}
