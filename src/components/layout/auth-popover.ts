import { html } from "hono/html";
import { isRegisteredUser, type AuthUser } from "../../lib/auth";
import { PasswordField, UsernameField } from "../auth/fields";

export function AuthPopover(user: AuthUser | null) {
  if (isRegisteredUser(user)) {
    return html`
      <div class="auth-popover">
        <button
          type="button"
          class="auth-trigger"
          popovertarget="auth-panel"
          style="anchor-name: --auth-trigger"
        >
          ${user.username}
        </button>
        <div
          id="auth-panel"
          class="auth-panel anchored-overlay"
          popover="auto"
          style="position-anchor: --auth-trigger"
        >
          <form method="post" action="/auth/logout">
            <button type="submit" class="btn-outline">Sign Out</button>
          </form>
        </div>
      </div>
    `;
  }

  return html`
    <div class="auth-popover">
      <button
        type="button"
        class="auth-trigger"
        popovertarget="auth-panel"
        style="anchor-name: --auth-trigger"
      >
        Log in
      </button>
      <div
        id="auth-panel"
        class="auth-panel anchored-overlay"
        popover="auto"
        style="position-anchor: --auth-trigger"
      >
        <p class="auth-title" id="auth-panel-title">Log in</p>
        <form
          method="post"
          action="/auth/login"
          class="auth-form"
          aria-labelledby="auth-panel-title"
        >
          ${UsernameField("auth-login-username")}
          ${PasswordField("auth-login-password", "current-password")}
          <button type="submit" class="btn-primary">Log in</button>
        </form>
        <p class="auth-title" id="auth-signup-title">Create login</p>
        <form
          method="post"
          action="/auth/signup"
          class="auth-form"
          aria-labelledby="auth-signup-title"
        >
          ${UsernameField("auth-signup-username")}
          ${PasswordField("auth-signup-password", "new-password")}
          <button type="submit" class="btn-outline">Create login</button>
        </form>
      </div>
    </div>
  `;
}
