import type { LivePatch } from "@/lib/datastar";
import { encodeQueryComponent, escapeHtml } from "@/lib/html";

const HEART_PATH =
  "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z";

/** Inline hearts — iOS WebKit often skips repainting a CSS mask when this toggle flips. */
function wishlistHearts(): string {
  return `<svg class="wishlist-heart wishlist-heart--outline" viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART_PATH}" fill="none" stroke="currentColor" stroke-width="2"/></svg><svg class="wishlist-heart wishlist-heart--solid" viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART_PATH}" fill="currentColor"/></svg>`;
}

export function AddToWishlistBtnHtml(productSlug: string, onWishlist: boolean): string {
  const stateClass = onWishlist ? " add-to-wishlist-btn--on-wishlist" : "";
  const label = onWishlist ? "Remove from wishlist" : "Add to wishlist";
  const pressed = onWishlist ? "true" : "false";
  const slug = encodeQueryComponent(productSlug);
  const endpoint = onWishlist ? "remove" : "add";
  const toggle =
    'el.classList.toggle("add-to-wishlist-btn--on-wishlist"); el.setAttribute("aria-pressed", el.classList.contains("add-to-wishlist-btn--on-wishlist") ? "true" : "false")';
  const action = `@post("/api/wishlist/${endpoint}?productSlug=${slug}").catch(() => { ${toggle} })`;
  return `<button type="button" id="add-to-wishlist-btn" class="btn-outline add-to-wishlist-btn${stateClass}" aria-label="${escapeHtml(label)}" aria-pressed="${pressed}" data-indicator="_addingToWishlist" data-attr:aria-busy="$_addingToWishlist" data-on:mousedown='${toggle}; ${action}'>${wishlistHearts()}<span class="visually-hidden">${escapeHtml(label)}</span></button>`;
}

export function liveWishlistBtnPatch(productSlug: string, onWishlist: boolean): LivePatch {
  return {
    topic: "wishlist.feedback",
    html: AddToWishlistBtnHtml(productSlug, onWishlist),
    mode: "replace",
  };
}

export function addToWishlistBtnSsePatch(productSlug: string, onWishlist: boolean) {
  return { html: AddToWishlistBtnHtml(productSlug, onWishlist), mode: "replace" as const };
}
