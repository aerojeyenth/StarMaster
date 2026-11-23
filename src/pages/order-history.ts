import { html } from "hono/html";
import { LoginFormFragment } from "../components/auth/login-forms";
import { OrderHistoryBody, OrderHistoryLede } from "../components/orders/order-history-region";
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

  return html`
    <div class="order-page">
      <div class="page-heading">
        <h1 id="main-heading" tabindex="-1">Orders</h1>
        ${OrderHistoryLede(rows)}
      </div>
      ${OrderHistoryBody(rows)}
    </div>
  `;
}
