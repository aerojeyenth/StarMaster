import type { LivePatch } from "../../lib/datastar";
import { escapeHtml } from "../../lib/html";

export const ORDER_PLACED_TOAST_MS = 4000;

function toastShell(body: string, role: "status" | "alert"): string {
  const live = role === "alert" ? "assertive" : "polite";
  return `<div id="toast-container"><div id="toast" data-init__delay.${ORDER_PLACED_TOAST_MS}ms="el.remove()" style="--toast-duration: ${ORDER_PLACED_TOAST_MS}ms" class="toast" role="${role}" aria-live="${live}">${body}</div></div>`;
}

export function orderPlacedToastHtml(): string {
  return toastShell(`Order placed. <a href="/order-history">View order history</a>`, "status");
}

export function orderFailedToastHtml(message: string): string {
  return toastShell(escapeHtml(message), "alert");
}

/** One-shot POST feedback when page live track is not ready. */
export function orderPlacedToastPatch() {
  return { html: orderPlacedToastHtml(), mode: "replace" as const };
}

export function orderFailedToastPatch(message: string) {
  return { html: orderFailedToastHtml(message), mode: "replace" as const };
}

/**
 * Same `cart.badge` subscription as the header count, so every open tab for the
 * account receives the toast. `#toast-container` is in the layout on every page.
 */
export function liveOrderPlacedToastPatch(): LivePatch {
  return {
    topic: "cart.badge",
    html: orderPlacedToastHtml(),
    mode: "replace",
  };
}
