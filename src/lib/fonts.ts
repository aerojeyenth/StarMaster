/** Bump when `public/styles.css` changes (cache-bust CDN `styles.css` in HTML). */
export const STYLES_CACHE_VERSION = "42";

const FONT_URL_RELATIVE = /url\("fonts\//g;

/**
 * Point `@font-face` at the app origin when CSS is served from the CDN so font
 * requests are same-origin with HTML (reliable browser HTTP cache, no `Vary: Origin`).
 * Local dev keeps relative `fonts/` (stylesheet and fonts share the app host).
 */
export function absolutizeFontUrlsInCss(css: string): string {
  const base = process.env.APP_ORIGIN?.trim().replace(/\/+$/, "");
  if (!base) return css;
  return css.replace(FONT_URL_RELATIVE, `url("${base}/fonts/`);
}

/**
 * Critical fonts fetched in parallel with CSS (see `document.ts`).
 * Keep this list small to avoid starving other high-priority assets.
 */
export const PRELOAD_FONTS = [
  "figtree-latin-400-normal.woff2",
  "figtree-latin-500-normal.woff2",
  "figtree-latin-600-normal.woff2",
  "newsreader-latin-700-normal.woff2",
] as const;