import { html } from "hono/html";
import type { CartLine } from "../../db/queries";
import { type AuthUser, isRegisteredUser } from "../../lib/auth";
import { LoginFormFragment } from "../auth/login-forms";
import { CartItem } from "./cart-item";

function OrderCartItems(items: CartLine[]) {
  if (items.length === 0) {
    return html`
      <div id="order-cart-items" class="order-items">
        <div class="empty-cart" role="status">
          <p class="muted">Your cart is empty. Add products from the catalog.</p>
          <p class="empty-cart-cta">
            <a href="/" class="btn-outline">Go to home</a>
          </p>
          <p class="empty-cart-cta">
            <a href="/order-history" class="btn-outline" data-no-prefetch>View order history</a>
          </p>
        </div>
      </div>
    `;
  }

  return html`
    <div id="order-cart-items" class="order-items">
      <div class="delivery-note">
        <p class="accent">Delivers in 2-4 weeks</p>
        <p class="muted">Need this sooner?</p>
      </div>
      <div class="cart-list">
        ${items.map((item) => CartItem(item))}
      </div>
    </div>
  `;
}

function OrderCartSummary(items: CartLine[]) {
  const total = items.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0);
  return html`
    <div id="order-cart-summary" class="summary-box">
      <p class="summary-total">
        Merchandise <span>$${total.toFixed(2)}</span>
      </p>
      <p class="muted">Demo checkout. Shipping and tax are not calculated.</p>
    </div>
  `;
}

function OrderCartActions(items: CartLine[], user: AuthUser | null) {
  const registered = isRegisteredUser(user);

  if (!registered) {
    // Kept out of OrderCartRegionString guest patches so cart SSE cannot
    // replace the form and wipe inline auth errors.
    return html`
      <div id="order-cart-actions">
        ${LoginFormFragment()}
      </div>
    `;
  }

  if (items.length === 0) {
    return html`<div id="order-cart-actions"></div>`;
  }

  return html`
    <div id="order-cart-actions">
      <form data-on:submit__prevent="@post('/api/orders/place')">
        <button type="submit" class="btn-primary btn-block">Place Order</button>
      </form>
    </div>
  `;
}

export function OrderCartRegion(items: CartLine[], user: AuthUser | null) {
  return html`
    <div id="order-cart-region">
      <div class="order-grid">
        ${OrderCartItems(items)}
        <div class="order-summary">
          ${OrderCartSummary(items)}
          ${OrderCartActions(items, user)}
        </div>
      </div>
    </div>
  `;
}

/** Full `#order-cart-region` so a live `replace` can swap the list, not morph it in place. */
export function OrderCartRegionHtml(items: CartLine[], user: AuthUser | null): string {
  return stringify(OrderCartRegion(items, user));
}

function stringify(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(stringify).join("");
  if (node == null || typeof node === "boolean") return "";
  return String(node);
}

/**
 * Cart SSE / mutation patches. Guests only get items + summary so the login
 * form (and any inline auth errors) is never replaced by a cart update.
 */
export function OrderCartRegionString(items: CartLine[], user: AuthUser | null): string {
  const parts = [OrderCartItems(items), OrderCartSummary(items)];
  if (isRegisteredUser(user)) {
    parts.push(OrderCartActions(items, user));
  }
  return parts.map(stringify).join("");
}
