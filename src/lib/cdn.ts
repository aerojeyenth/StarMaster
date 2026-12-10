/** Production R2 custom domain (see Dockerfile / docker-compose defaults). */
export const STARMASTER_CDN_ORIGIN = "https://cdn.starmaster.online";

/** cdnjs — highlight.js on `/architecture` only. */
export const HIGHLIGHTJS_CDN_ORIGIN = "https://cdnjs.cloudflare.com";

/** Umami Cloud analytics script host. */
export const UMAMI_ORIGIN = "https://cloud.umami.is";
/** Umami event collection API (`script.js` POSTs here). */
export const UMAMI_GATEWAY_ORIGIN = "https://gateway.umami.is";
export const UMAMI_WEBSITE_ID = "7f373266-fd6c-43c5-a41e-9913e7a3d81c";
const HIGHLIGHTJS_VERSION = "11.12.0";

/** Load Umami script + CSP entries (off under `bun dev` / `NODE_ENV=development`). */
export function umamiAnalyticsEnabled(): boolean {
  const disabled = process.env.UMAMI_DISABLED?.trim().toLowerCase();
  if (disabled === "1" || disabled === "true" || disabled === "yes") return false;
  const enabled = process.env.UMAMI_ENABLED?.trim().toLowerCase();
  if (enabled === "1" || enabled === "true" || enabled === "yes") return true;
  return process.env.NODE_ENV === "production";
}

export function highlightJsCdnAsset(path: string): string {
  return `${HIGHLIGHTJS_CDN_ORIGIN}/ajax/libs/highlight.js/${HIGHLIGHTJS_VERSION}/${path}`;
}

export function highlightJsThemeStylesheet(theme: "light" | "dark"): string {
  return highlightJsCdnAsset(
    theme === "dark" ? "styles/github-dark.min.css" : "styles/github.min.css",
  );
}

/** Default app origins for R2 CORS when `CDN_CORS_ORIGINS` / `APP_ORIGIN` are unset. */
export const STARMASTER_APP_ORIGINS = [
  "https://starmaster.online",
  "https://www.starmaster.online",
  /** Coolify staging (see loadtest defaults). */
  "https://starmaster.89.116.33.105.sslip.io",
] as const;

/** Strip trailing slashes from configured CDN base URLs. */
export function stripCdnBase(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  return trimmed.replace(/\/+$/, "");
}

/** Base URL for bundled JS/CSS/SVG (e.g. `https://cdn.example.com/static`). */
export function staticCdnBase(): string | undefined {
  return stripCdnBase(process.env.STATIC_CDN_BASE_URL);
}

/** Base URL for pre-warmed WebP objects (e.g. `https://cdn.example.com/img`). */
export function imageCdnBase(): string | undefined {
  return stripCdnBase(process.env.IMAGE_CDN_BASE_URL);
}

/**
 * Public URL for a file under `public/` (or minified styles served as `styles.css`).
 * Falls back to same-origin paths when `STATIC_CDN_BASE_URL` is unset (local dev).
 */
export function staticSrc(file: string, version?: string): string {
  const name = file.startsWith("/") ? file.slice(1) : file;
  const base = staticCdnBase();
  const url = base ? `${base}/${name}` : `/${name}`;
  if (!version) return url;
  return `${url}${url.includes("?") ? "&" : "?"}v=${encodeURIComponent(version)}`;
}

/** Public app origin for absolute URLs (OG tags, etc.). */
export function appOrigin(): string {
  const configured = process.env.APP_ORIGIN?.trim().replace(/\/+$/, "");
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      return configured;
    }
  }
  return STARMASTER_APP_ORIGINS[0];
}

/** Absolute canonical URL for a request path (query string stripped). */
export function canonicalUrl(pathname = "/"): string {
  const origin = appOrigin();
  if (!pathname || pathname === "/") return origin;
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${origin}${path.replace(/\/+$/, "") || ""}`;
}

/**
 * Absolute same-origin URL for a file served by the Hono app (never the static CDN).
 * Open Graph / Twitter crawlers are unreliable with cross-origin CDN image URLs.
 */
export function absoluteStaticSrc(file: string, version?: string): string {
  const name = file.startsWith("/") ? file.slice(1) : file;
  const path = `/${name}`;
  const withVersion = version
    ? `${path}${path.includes("?") ? "&" : "?"}v=${encodeURIComponent(version)}`
    : path;
  return `${appOrigin()}${withVersion}`;
}

/** Latin WOFF2 on the app origin (same site as HTML for browser font cache). */
export function fontSrc(file: string): string {
  const name = file.startsWith("/") ? file.slice(1) : file;
  return `/fonts/${name}`;
}

function originsFromCommaList(raw: string | undefined): string[] {
  const origins: string[] = [];
  if (!raw?.trim()) return origins;
  for (const part of raw.split(",")) {
    const trimmed = part.trim().replace(/\/+$/, "");
    if (!trimmed) continue;
    try {
      origins.push(new URL(trimmed).origin);
    } catch {
      origins.push(trimmed);
    }
  }
  return origins;
}

/**
 * CDN host origins for `<link rel="preconnect">` when assets are off the app origin.
 * Empty in local dev (same-origin `/styles.css`, etc.).
 */
export function cdnPreconnectOrigins(): string[] {
  const origins = new Set<string>();
  for (const base of [staticCdnBase(), imageCdnBase()]) {
    if (!base) continue;
    try {
      origins.add(new URL(base).origin);
    } catch {
      // ignore invalid env
    }
  }
  return [...origins];
}

/** CSP `script-src` / `style-src` / `img-src` entries for configured CDN hosts. */
export function cdnAllowedOrigins(): string[] {
  const origins = new Set<string>();
  for (const base of [staticCdnBase(), imageCdnBase()]) {
    if (!base) continue;
    try {
      origins.add(new URL(base).origin);
    } catch {
      // ignore invalid env
    }
  }

  const usesCdn =
    origins.size > 0 ||
    process.env.NODE_ENV === "production" ||
    process.env.STATIC_CDN_BASE_URL?.includes("cdn.starmaster.online") ||
    process.env.IMAGE_CDN_BASE_URL?.includes("cdn.starmaster.online");

  if (usesCdn) {
    origins.add(STARMASTER_CDN_ORIGIN);
  }

  return [...origins];
}

/**
 * Origins allowed to read R2 objects (CORS `Access-Control-Allow-Origin`).
 * Set `CDN_CORS_ORIGINS` (comma-separated) and/or `APP_ORIGIN`; local dev ports are always included.
 */
export function cdnCorsAllowedOrigins(): string[] {
  const origins = new Set<string>();
  for (const o of originsFromCommaList(process.env.CDN_CORS_ORIGINS)) {
    origins.add(o);
  }
  for (const o of originsFromCommaList(process.env.APP_ORIGIN)) {
    origins.add(o);
  }

  if (!process.env.CDN_CORS_ORIGINS?.trim() && !process.env.APP_ORIGIN?.trim()) {
    for (const o of STARMASTER_APP_ORIGINS) {
      origins.add(o);
    }
  }

  for (const host of ["localhost", "127.0.0.1"]) {
    origins.add(`http://${host}:3000`);
    origins.add(`http://${host}:3344`);
  }

  return [...origins];
}

export function placeholderSrc(): string {
  return staticSrc("placeholder.svg");
}
