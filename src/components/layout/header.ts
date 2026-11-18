import { html, raw } from "hono/html";
import type { AuthUser } from "../../lib/auth";
import { CartBadgeHtml } from "../cart/cart-badge";
import { AuthPopover } from "./auth-popover";
import { SearchBox } from "./search-box";

export function Header(user: AuthUser | null, cartCount: number) {
  return html`
    <header class="site-header">
      <div class="header-top">${AuthPopover(user)}</div>
      <div class="header-main">
        <a href="/" class="logo">StarMaster</a>
        <div class="header-tools">
          ${SearchBox()}
          <nav class="header-links" aria-label="Orders">
            <a href="/order" class="order-link">
              ORDER ${raw(CartBadgeHtml(cartCount))}
            </a>
            <a href="/order-history" class="history-link desktop-only"
              >ORDER HISTORY</a
            >
            <a href="/order-history" class="history-link mobile-only">
              <span aria-hidden="true">☰</span>
              <span class="visually-hidden">Order History</span>
            </a>
          </nav>
        </div>
      </div>
    </header>
  `;
}
