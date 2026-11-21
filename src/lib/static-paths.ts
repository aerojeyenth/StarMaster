/** URL paths served as bundled JS/CSS/SVG from `src/index.ts` (not API). */
export const STATIC_ASSET_PATHS = new Set([
  "/styles.css",
  "/datastar.js",
  "/datastar-persist-scroll.js",
  "/datastar-star-navigate.js",
  "/theme.js",
  "/popover.min.js",
  "/placeholder.svg",
]);

export function isStaticAssetPath(path: string): boolean {
  return STATIC_ASSET_PATHS.has(path);
}

/** On-demand WebP variants from `serveOptimizedImage` (`GET /img/:key`). */
export function isOptimizedImagePath(path: string): boolean {
  return path.startsWith("/img/");
}
