import { PAGE_HEADER_MARKER } from "../components/layout/document";
import { Header } from "../components/layout/header";
import { LruCache } from "../db/lru";
import type { AuthUser } from "./auth";
import { htmlString } from "./html-string";

/** Nonce-shaped sentinel substituted on every catalog HTML request. */
export const PAGE_NONCE_PLACEHOLDER = "smNoncePlaceholder00001";

/** Valid 32-hex tab_id sentinel substituted per request. */
export const PAGE_TAB_ID_PLACEHOLDER = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

const enabled = process.env.PAGE_RENDER_CACHE !== "false";
const maxEntries = Math.max(1, Number(process.env.PAGE_RENDER_CACHE_MAX ?? 500) || 500);

const cache = new LruCache<string, string>(maxEntries);

export function clearPageRenderCache(): void {
  cache.clear();
}

/** Return cached HTML for `cacheKey`, or build + store when enabled. */
export function getCachedPage(cacheKey: string, build: () => string): string {
  if (!enabled) return build();

  const hit = cache.get(cacheKey);
  if (hit !== undefined) return hit;

  const body = build();
  cache.set(cacheKey, body);
  return body;
}

export type PersonalizeOpts = {
  nonce: string;
  tabId: string;
  user: AuthUser | null;
  cartCount: number;
  withSidebar: boolean;
};

/** Splice per-request nonce, tabId, and header into a cached catalog shell. */
export function personalizeCachedPage(cached: string, opts: PersonalizeOpts): string {
  const headerHtml = htmlString(Header(opts.user, opts.cartCount, opts.withSidebar));
  let out = cached.replaceAll(PAGE_HEADER_MARKER, headerHtml);
  out = out.replaceAll(PAGE_NONCE_PLACEHOLDER, opts.nonce);
  out = out.replaceAll(PAGE_TAB_ID_PLACEHOLDER, opts.tabId);

  if (process.env.NODE_ENV !== "production") {
    if (
      out.includes(PAGE_HEADER_MARKER) ||
      out.includes(PAGE_NONCE_PLACEHOLDER) ||
      out.includes(PAGE_TAB_ID_PLACEHOLDER)
    ) {
      throw new Error("page-render-cache: sentinel remained after personalize");
    }
  }

  return out;
}
