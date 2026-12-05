import type { LivePatch } from "@/lib/datastar";
import { encodeQueryComponent, escapeHtml } from "@/lib/html";

export function AddToWishlistBtnHtml(productSlug: string, onWishlist: boolean): string {
  const stateClass = onWishlist ? " add-to-wishlist-btn--on-wishlist" : "";
  const label = onWishlist ? "Remove from wishlist" : "Add to wishlist";
  const pressed = onWishlist ? "true" : "false";
  const slug = encodeQueryComponent(productSlug);
  const action = onWishlist
    ? `@post("/api/wishlist/remove?productSlug=${slug}")`
    : `@post("/api/wishlist/add?productSlug=${slug}")`;
  // click (not pointerdown): iOS WebKit can miss the solid icon if we replace mid-touch
  return `<button type="button" id="add-to-wishlist-btn" class="btn-outline add-to-wishlist-btn icon-start icon-only${stateClass}" aria-label="${escapeHtml(label)}" aria-pressed="${pressed}" data-indicator="_addingToWishlist" data-attr:aria-busy="$_addingToWishlist" data-on:click='${action}'><span class="visually-hidden">${escapeHtml(label)}</span></button>`;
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
