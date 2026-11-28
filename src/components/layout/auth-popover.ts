import { html, raw } from "hono/html";
import { type AuthUser, isRegisteredUser } from "../../lib/auth";
import { escapeHtml } from "../../lib/html";
import { usernameInitials } from "../../lib/user-display";
import { LoginFormFragment } from "../auth/login-forms";
import { AUTH_CART_BADGE_ID, CartBadgeHtml } from "../cart/cart-badge";

export function AuthPopover(user: AuthUser | null, cartCount = 0) {
  if (isRegisteredUser(user)) {
    const initials = usernameInitials(user.username);
    const usernameId = "auth-account-username";

    return html`
      <div class="auth-popover">
        <button
          type="button"
          class="auth-trigger auth-trigger--avatar"
          popovertarget="auth-panel"
          style="anchor-name: --auth-trigger"
          aria-label=${`Account menu for ${user.username}`}
        >
          <span class="auth-avatar" aria-hidden="true">${initials}</span>
        </button>
        <div
          id="auth-panel"
          class="auth-panel auth-panel--account anchored-overlay"
          popover="auto"
          style="position-anchor: --auth-trigger"
          aria-labelledby=${usernameId}
        >
          <div class="auth-account-card">
            <header class="auth-account-head">
              <span class="auth-avatar auth-avatar--lg" aria-hidden="true">${initials}</span>
              <div class="auth-account-meta">
                <p id=${usernameId} class="auth-account-name">${escapeHtml(user.username)}</p>
                <p class="auth-account-status">Signed in</p>
              </div>
            </header>
            <nav class="auth-account-nav" aria-label="Account shortcuts">
              <a href="/order-history" class="auth-account-link icon-start" data-no-prefetch
                >Order history</a
              >
              <a href="/wishlist" class="auth-account-link icon-start" data-no-prefetch
                >Wishlist</a
              >
              <a href="/order" class="auth-account-link icon-start" data-no-prefetch
                >Cart${raw(CartBadgeHtml(cartCount, { id: AUTH_CART_BADGE_ID }))}</a
              >
            </nav>
            <form method="post" action="/auth/logout" class="auth-account-footer">
              <button type="submit" class="auth-account-sign-out icon-start">Sign out</button>
            </form>
          </div>
        </div>
      </div>
    `;
  }

  return html`
    <div class="auth-popover">
      <button
        type="button"
        class="auth-trigger icon-start icon-end"
        popovertarget="auth-panel"
        style="anchor-name: --auth-trigger"
        aria-label="Log in or sign up"
      >
        <span class="auth-label">Log in</span>
      </button>
      <div
        id="auth-panel"
        class="auth-panel auth-panel--login anchored-overlay"
        popover="auto"
        style="position-anchor: --auth-trigger"
      >
        ${LoginFormFragment({
          idPrefix: "auth",
          loginTitle: "Log in",
          modeSignal: "_headerAuthMode",
        })}
        <nav class="auth-guest-nav" aria-label="Shopping shortcuts">
          <a href="/order-history" class="auth-account-link icon-start" data-no-prefetch
            >Order history</a
          >
          <a href="/order" class="auth-account-link icon-start" data-no-prefetch
            >Cart${raw(CartBadgeHtml(cartCount, { id: AUTH_CART_BADGE_ID }))}</a
          >
        </nav>
      </div>
    </div>
  `;
}
