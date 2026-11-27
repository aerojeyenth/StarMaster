import type { LivePatch } from "../../lib/datastar";

export const ORDER_PLACED_TOAST_MS = 4000;

export function orderPlacedToastHtml(): string {
  return `<div id="toast-container"><div id="toast" data-init__delay.${ORDER_PLACED_TOAST_MS}ms="el.remove()" style="--toast-duration: ${ORDER_PLACED_TOAST_MS}ms" class="toast" role="status" aria-live="polite">Order placed. <a href="/order-history">View order history</a></div></div>`;
}

/** One-shot POST feedback when page live track is not ready. */
export function orderPlacedToastPatch() {
  return { html: orderPlacedToastHtml(), mode: "replace" as const };
}

/** Live `/live` fan-out on `page:${pageInstanceId}`; `replace` targets `#toast-container`. */
export function liveOrderPlacedToastPatch(): LivePatch {
  return {
    topic: "cart.feedback",
    html: orderPlacedToastHtml(),
    mode: "replace",
  };
}
