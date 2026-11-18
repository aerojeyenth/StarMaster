/** Product slugs are client-supplied on cart mutations; reject path/control junk. */
export function isValidProductSlug(
  value: string | null | undefined,
): value is string {
  if (typeof value !== "string") return false;
  if (value.length < 1 || value.length > 200) return false;
  if (/[\\/\x00-\x1f]/.test(value)) return false;
  return true;
}

/**
 * Allow only relative same-origin paths from Referer (no open redirect).
 */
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
