export const DEFAULT_META_DESCRIPTION =
  "Explore a million-SKU open-source catalog on StarMaster—server-rendered shelves, live cart and search over the wire. Built with Hono, Bun, and Datastar.";

const META_DESCRIPTION_MAX = 160;

/** Normalize and truncate text for `<meta name="description">` (≈160 chars for SERPs). */
export function metaDescription(text: string, max = META_DESCRIPTION_MAX): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 1).trimEnd()}…`;
}

/** Escape text for safe interpolation into HTML element content. */
export function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Encode a query-string value for Datastar `@get`/`@post` URLs in HTML attributes.
 * `encodeURIComponent` leaves `'` unescaped (ECMAScript); that breaks single-quoted
 * attributes for slugs like `crafters'-loom`.
 */
export function encodeQueryComponent(value: string): string {
  return encodeURIComponent(value).replaceAll("'", "%27");
}
