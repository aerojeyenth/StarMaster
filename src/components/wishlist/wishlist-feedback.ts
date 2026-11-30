import type { LivePatch } from "@/lib/datastar";
import { escapeHtml } from "@/lib/html";

export function AddToWishlistMsgHtml(message: string): string {
  return `<p id="add-to-wishlist-msg" data-init__delay.3000ms="el.textContent=''; el.classList.remove('form-msg-success')" class="form-msg add-to-wishlist-msg form-msg-success" role="status" aria-live="polite">${escapeHtml(message)}</p>`;
}

export function liveWishlistFeedbackPatch(message: string): LivePatch {
  return {
    topic: "wishlist.feedback",
    html: AddToWishlistMsgHtml(message),
    mode: "replace",
  };
}

export function addToWishlistFeedbackSsePatch(message: string) {
  return { html: AddToWishlistMsgHtml(message), mode: "replace" as const };
}
