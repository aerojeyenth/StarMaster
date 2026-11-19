export const DEFAULT_META_DESCRIPTION =
  "Browse and shop thousands of products on StarMaster—explore collections, categories, and product details.";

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
