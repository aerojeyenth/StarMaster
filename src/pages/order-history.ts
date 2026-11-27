import { html, raw } from "hono/html";
import { LoginFormFragment } from "../components/auth/login-forms";
import {
  OrderHistoryLede,
  OrderHistoryPaginatedRegion,
  type OrderHistoryView,
} from "../components/orders/order-history-region";
import { type AuthUser, isRegisteredUser } from "../lib/auth";

/** `layout({ datastarIntl })` — only when this page renders order dates via `@intl`. */
export function orderHistoryNeedsDatastarIntl(user: AuthUser | null): boolean {
  return isRegisteredUser(user);
}

export function OrderHistoryPage(user: AuthUser | null, view: OrderHistoryView | null) {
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

  const signals = view
    ? raw(`data-signals="{orders: {offset: ${view.offset}, pageSize: ${view.pageSize}}}"`)
    : raw(`data-signals="{orders: {offset: 0, pageSize: 5}}"`);

  return html`
    <div class="order-page" ${signals}>
      <div class="page-heading">
        <h1 id="main-heading" tabindex="-1">Orders</h1>
        ${view ? OrderHistoryLede(view.totalOrders) : html``}
      </div>
      ${view ? OrderHistoryPaginatedRegion(view) : html``}
    </div>
  `;
}
