import { html } from "hono/html";
import type { AuthUser } from "../lib/auth";
import type { CartLine } from "../db/queries";
import { OrderCartRegion } from "../components/cart/order-cart-region";

export function OrderPage(items: CartLine[], user: AuthUser | null) {
  // Stable wrapper holds the order-cart SSE subscription so morphing
  // #order-cart-region does not tear down / reopen the stream.
  return html`
    <div class="order-page">
      <div class="page-heading">
        <h1 id="main-heading" tabindex="-1">Order</h1>
      </div>
      <div
        data-init="@get('/api/sse/cart?channel=order-cart', { openWhenHidden: true, requestCancellation: window.sseController() })"
      >
        ${OrderCartRegion(items, user)}
      </div>
    </div>
  `;
}
