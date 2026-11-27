import type { LivePatch } from "../../lib/datastar";

export const AUTH_CART_BADGE_ID = "cart-badge-auth";

const HEADER_CART_BADGE_ID = "cart-badge";

export function CartBadgeHtml(count: number, opts?: { pulse?: boolean; id?: string }): string {
  const id = opts?.id ?? HEADER_CART_BADGE_ID;
  const pulseClass = opts?.pulse ? " cart-badge-pulse" : "";
  if (count <= 0) {
    return `<span id="${id}" class="cart-badge${pulseClass}" hidden></span>`;
  }
  return `<span id="${id}" class="cart-badge${pulseClass}">${count}</span>`;
}

export function allCartBadgesHtml(count: number, opts?: { pulse?: boolean }): string {
  return [
    CartBadgeHtml(count, opts),
    CartBadgeHtml(count, { ...opts, id: AUTH_CART_BADGE_ID }),
  ].join("\n");
}

export function liveCartBadgePatch(count: number): LivePatch {
  return {
    html: allCartBadgesHtml(count, { pulse: true }),
    topic: "cart.badge",
    mode: "replace",
  };
}

/** Clear after display; keep `#add-to-cart-msg` in the DOM so Datastar `replace` can run again. */
export function AddToCartMsgHtml(message: string): string {
  return `<p id="add-to-cart-msg" data-init__delay.3000ms="el.textContent=''; el.classList.remove('form-msg-success')" class="form-msg add-to-cart-msg form-msg-success" role="status" aria-live="polite">${escapeHtml(message)}</p>`;
}

/** Live `/live` fan-out on `page:${pageInstanceId}`; `replace` targets `#add-to-cart-msg`. */
export function liveCartFeedbackPatch(message: string): LivePatch {
  return {
    topic: "cart.feedback",
    html: AddToCartMsgHtml(message),
    mode: "replace",
  };
}

/** One-shot POST feedback when page live track is not ready; `replace` replays `add-to-cart-msg-in` in CSS. */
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
