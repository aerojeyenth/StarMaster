import { html } from "hono/html";
import { LoginFormFragment } from "../components/auth/login-forms";
import { groupOrderHistory, HistoryOrderGroup } from "../components/orders/history-order";
import type { OrderHistoryRow } from "../db/queries";
import { type AuthUser, isRegisteredUser } from "../lib/auth";

export function OrderHistoryPage(user: AuthUser | null, rows: OrderHistoryRow[]) {
  if (!isRegisteredUser(user)) {
    return html`
      <div class="order-page">
        <div class="page-heading">
          <h1 id="main-heading" tabindex="-1">Orders</h1>
          <p class="page-lede muted">Sign in to see past purchases and PO numbers.</p>
        </div>
        <div class="history-login summary-box">
          ${LoginFormFragment({
            idPrefix: "history",
            loginTitle: "Log in to view order history",
            modeSignal: "_historyAuthMode",
          })}
        </div>
      </div>
    `;
  }

  const groups = groupOrderHistory(rows);
  const count = groups.length;

  return html`
    <div class="order-page">
      <div class="page-heading">
        <h1 id="main-heading" tabindex="-1">Orders</h1>
        <p class="page-lede muted">
          ${
            count === 0
              ? "Your placed orders will show up here."
              : `${count.toLocaleString()} previous ${count === 1 ? "order" : "orders"}`
          }
        </p>
      </div>

      ${
        rows.length === 0
          ? html`
            <div class="empty-cart" role="status">
              <p class="accent">No orders yet</p>
              <p class="muted">When you place an order from the cart, it will appear here.</p>
              <p class="history-empty-cta">
                <a href="/order" class="btn-outline">Go to cart</a>
              </p>
            </div>
          `
          : html`
            <section class="history-orders" aria-label="Order history">
              <div class="history-list">
                ${groups.map((group) => HistoryOrderGroup(group))}
              </div>
            </section>
          `
      }
    </div>
  `;
}
