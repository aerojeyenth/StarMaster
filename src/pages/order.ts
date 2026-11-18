import { html } from "hono/html";
import type { AuthUser } from "../lib/auth";
import type { CartLine } from "../db/queries";
import { OrderCartRegion } from "../components/cart/order-cart-region";

export function OrderPage(items: CartLine[], user: AuthUser | null) {
  return html`
    <div class="order-page">
      <div class="page-heading">
        <h1 id="main-heading" tabindex="-1">Order</h1>
      </div>
      ${OrderCartRegion(items, user)}
    </div>
  `;
}
