import { html } from "hono/html";
import type { CartLine } from "../../db/queries";
import { type AuthUser, isRegisteredUser } from "../../lib/auth";
import { LoginFormFragment } from "../auth/login-forms";
import { CartItem } from "./cart-item";

export function OrderCartRegion(items: CartLine[], user: AuthUser | null) {
  const total = items.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0);
  const registered = isRegisteredUser(user);

  return html`
    <div id="order-cart-region">
      <div class="order-grid">
        <div class="order-items">
          ${
            items.length > 0
              ? html`
                <div class="delivery-note">
                  <p class="accent">Delivers in 2-4 weeks</p>
                  <p class="muted">Need this sooner?</p>
                </div>
                <div class="cart-list">
                  ${items.map((item) => CartItem(item))}
                </div>
              `
              : html`<p>No items in cart</p>`
          }
        </div>
        <div class="order-summary">
          <div class="summary-box">
            <p class="summary-total">
              Merchandise <span>$${total.toFixed(2)}</span>
            </p>
            <p class="muted">Applicable shipping and tax will be added.</p>
          </div>
          ${
            registered
              ? items.length > 0
                ? html`
                  <form method="post" action="/api/orders/place">
                    <button type="submit" class="btn-primary btn-block">
                      Place Order
                    </button>
                  </form>
                `
                : html``
              : LoginFormFragment()
          }
        </div>
      </div>
    </div>
  `;
}

export function OrderCartRegionString(items: CartLine[], user: AuthUser | null): string {
  // Render via html template then stringify for SSE patches.
  const node = OrderCartRegion(items, user);
  return Array.isArray(node) ? node.join("") : String(node);
}
