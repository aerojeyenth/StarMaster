/** Product slugs are client-supplied on cart mutations; reject path/control junk. */
export function isValidProductSlug(value: string | null | undefined): value is string {
  if (typeof value !== "string") return false;
  if (value.length < 1 || value.length > 200) return false;
  if (/[\\/\x00-\x1f]/.test(value)) return false;
  return true;
}

/**
 * Allow only relative same-origin paths from Referer (no open redirect).
 */
const RESERVED_COLLECTION_SLUGS = new Set([
  "api",
  "img",
  "auth",
  "architecture",
  "styles.css",
  "datastar.js",
  "theme.js",
  "popover.min.js",
  "placeholder.svg",
  "sse-router.js",
  "healthz",
]);

/**
 * Same-origin path for SSE navigate (`GET /api/navigate`). Rejects off-origin and API self-calls.
 */
export function safeNavigatePath(path: string): string | null {
  if (!path.startsWith("/") || path.startsWith("//")) return null;
  if (path.startsWith("/api/")) return null;
  if (path.includes("\\") || path.includes("\0")) return null;
  if (path.length > 2048) return null;
  return path;
}

export function isReservedTopLevelSlug(slug: string): boolean {
  return RESERVED_COLLECTION_SLUGS.has(slug);
}

export function safeRedirectPath(referer: string | undefined): string {
  if (!referer) return "/";
  try {
    const path = new URL(referer).pathname;
    if (path === "/order" || path.startsWith("/order/")) return "/order";
    if (path.startsWith("/") && !path.startsWith("//")) return path;
  } catch {
    // ignore malformed referer
  }
  return "/";
}
