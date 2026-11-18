import { html } from "hono/html";
import { PasswordField, UsernameField } from "./fields";

export function LoginFormFragment(error?: string) {
  return html`
    <div class="login-block">
      <p class="auth-title" id="order-login-title">Log in to place an order</p>
      ${error ? html`<p class="form-error" role="alert">${error}</p>` : html``}
      <form
        method="post"
        action="/auth/login"
        class="auth-form"
        aria-labelledby="order-login-title"
      >
        ${UsernameField("order-login-username")}
        ${PasswordField("order-login-password", "current-password")}
        <button type="submit" class="btn-primary">Log in</button>
      </form>
      <p class="auth-title" id="order-signup-title">Create login</p>
      <form
        method="post"
        action="/auth/signup"
        class="auth-form"
        aria-labelledby="order-signup-title"
      >
        ${UsernameField("order-signup-username")}
        ${PasswordField("order-signup-password", "new-password")}
        <button type="submit" class="btn-outline">Create login</button>
      </form>
    </div>
  `;
}
