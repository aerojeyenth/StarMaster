export function CartBadgeHtml(count: number): string {
  if (count <= 0) {
    return `<span id="cart-badge" class="cart-badge" hidden></span>`;
  }
  return `<span id="cart-badge" class="cart-badge">${count}</span>`;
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
