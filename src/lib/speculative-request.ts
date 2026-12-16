import type { Context } from "hono";

/**
 * Speculation Rules prefetch/prerender (`Sec-Purpose: prefetch` or `prefetch;prerender`),
 * plus legacy `Purpose: prefetch`.
 */
export function isSpeculativeRequest(c: Context): boolean {
  const purpose =
    `${c.req.header("Sec-Purpose") ?? ""} ${c.req.header("Purpose") ?? ""}`.toLowerCase();
  if (purpose.includes("prefetch") || purpose.includes("prerender")) return true;
  // Set by our speculation rules (`tag: starmaster-prefetch`) even if Sec-Purpose is stripped.
  return Boolean(c.req.header("Sec-Speculation-Tags"));
}
