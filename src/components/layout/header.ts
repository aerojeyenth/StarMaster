import { html, raw } from "hono/html";
import type { AuthUser } from "../../lib/auth";
import { CartBadgeHtml } from "../cart/cart-badge";
import { AuthPopover } from "./auth-popover";
import { SearchBox } from "./search-box";

export function Header(
  user: AuthUser | null,
  cartCount: number,
  showCategoryNav = false,
  logoOnly = false,
) {
  if (logoOnly) {
    return html`
      <header class="site-header">
        <div class="header-bar header-bar--logo-only">
          <div class="header-start">
            <a href="/" class="logo"
              ><span class="logo-mark" aria-hidden="true">✦</span> StarMaster</a
            >
          </div>
        </div>
      </header>
    `;
  }

  return html`
    <header class="site-header">
      <div class="header-bar">
        <div class="header-start">
          ${
            showCategoryNav
              ? html`<label
                for="sidebar-toggle"
                class="category-nav-toggle mobile-only icon-start menu-toggle"
              >
                <span class="visually-hidden">Browse categories</span>
              </label>`
              : raw("")
          }
          <a href="/" class="logo"
            ><span class="logo-mark" aria-hidden="true">✦</span> StarMaster</a
          >
        </div>
        <div class="header-search">${SearchBox()}</div>
        <nav class="header-actions" aria-label="Account and shopping">
          <a href="/order" class="cart-link icon-start" aria-label="Cart" data-no-prefetch>
            <span class="cart-link-label">Cart</span>
            ${raw(CartBadgeHtml(cartCount))}
          </a>
          <a href="/wishlist" class="wishlist-link icon-start desktop-only" data-no-prefetch
            >Wishlist</a
          >
          <a
            href="/order-history"
            class="orders-link icon-start desktop-only"
            data-no-prefetch
            >Orders</a
          >
          <a
            href="/order-history"
            class="orders-link icon-start icon-only mobile-only"
            data-no-prefetch
          >
            <span class="visually-hidden">Orders</span>
          </a>
          ${AuthPopover(user, cartCount)}
        </nav>
      </div>
    </header>
  `;
}
