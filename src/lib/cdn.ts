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
  return [...origins];
}

export function placeholderSrc(): string {
  return staticSrc("placeholder.svg");
}
