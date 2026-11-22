import type { LivePatch } from "../../lib/datastar";

export function CartBadgeHtml(count: number, opts?: { pulse?: boolean }): string {
  const pulseClass = opts?.pulse ? " cart-badge-pulse" : "";
  if (count <= 0) {
    return `<span id="cart-badge" class="cart-badge${pulseClass}" hidden></span>`;
  }
  return `<span id="cart-badge" class="cart-badge${pulseClass}">${count}</span>`;
}

export function liveCartBadgePatch(count: number): LivePatch {
  return {
    html: CartBadgeHtml(count, { pulse: true }),
    topic: "cart.badge",
    mode: "replace",
  };
}

export function AddToCartMsgHtml(message: string): string {
  return `<p id="add-to-cart-msg" class="form-msg add-to-cart-msg form-msg-success" role="status" aria-live="polite">${escapeHtml(message)}</p>`;
}

/** One-shot POST feedback; `replace` replays `add-to-cart-msg-in` in CSS. */
export function addToCartFeedbackSsePatch(message: string) {
  return { html: AddToCartMsgHtml(message), mode: "replace" as const };
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
