/** Product slugs are client-supplied on cart mutations; reject path/control junk. */
export function isValidProductSlug(value: string | null | undefined): value is string {
  if (typeof value !== "string") return false;
  if (value.length < 1 || value.length > 200) return false;
  if (/[\\/\x00-\x1f]/.test(value)) return false;
  return true;
}

/** Normalize a client-supplied or referer-derived pathname (no open redirect). */
export function safeRedirectPathname(path: string | undefined): string | null {
  if (typeof path !== "string") return null;
  const trimmed = path.trim();
  if (trimmed.length < 1 || trimmed.length > 512) return null;
  if (trimmed.includes("://") || trimmed.startsWith("//")) return null;
  if (!trimmed.startsWith("/")) return null;
  if (/[\\\x00-\x1f]/.test(trimmed)) return null;

  const pathname = trimmed.split(/[?#]/, 1)[0] ?? trimmed;
  if (pathname === "/order" || pathname.startsWith("/order/")) return "/order";
  return pathname;
}

/**
 * Allow only relative same-origin paths from Referer (no open redirect).
 */
export function safeRedirectPath(referer: string | undefined): string {
  if (!referer) return "/";
  try {
    const path = new URL(referer).pathname;
    return safeRedirectPathname(path) ?? "/";
  } catch {
    // ignore malformed referer
  }
  return "/";
}

/** Prefer explicit returnTo from the auth form; Referer is a fallback for non-Datastar POSTs. */
export function authRedirectTarget(
  returnTo: string | undefined,
  referer: string | undefined,
): string {
  return safeRedirectPathname(returnTo) ?? safeRedirectPath(referer);
}
