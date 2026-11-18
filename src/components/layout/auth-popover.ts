import { html } from "hono/html";
import { type AuthUser, isRegisteredUser } from "../../lib/auth";
import { LoginFormFragment } from "../auth/login-forms";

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
        ${LoginFormFragment({
          idPrefix: "auth",
          loginTitle: "Log in",
          modeSignal: "_headerAuthMode",
        })}
      </div>
    </div>
  `;
}
