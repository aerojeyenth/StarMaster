import type { PatchFragment } from "../../lib/datastar";

export function CartBadgeHtml(count: number, opts?: { pulse?: boolean }): string {
  const pulseClass = opts?.pulse ? " cart-badge-pulse" : "";
  if (count <= 0) {
    return `<span id="cart-badge" class="cart-badge${pulseClass}" hidden></span>`;
  }
  return `<span id="cart-badge" class="cart-badge${pulseClass}">${count}</span>`;
}

export function liveCartBadgePatch(count: number): PatchFragment {
  return {
    html: CartBadgeHtml(count, { pulse: true }),
    channel: "badge",
    mode: "replace",
  };
}

export function liveAddToCartMsgPatch(message: string): PatchFragment {
  return {
    html: AddToCartMsgHtml(message),
    channel: "badge",
    mode: "replace",
  };
}

export function AddToCartMsgHtml(message: string): string {
  return `<p id="add-to-cart-msg" class="form-msg add-to-cart-msg form-msg-success" role="status" aria-live="polite">${escapeHtml(message)}</p>`;
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
