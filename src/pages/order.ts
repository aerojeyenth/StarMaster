import { html } from "hono/html";
import { OrderCartRegion } from "../components/cart/order-cart-region";
import type { CartLine } from "../db/queries";
import type { AuthUser } from "../lib/auth";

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
