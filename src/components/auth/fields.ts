import { html } from "hono/html";

export function UsernameField(id: string) {
  return html`
    <div class="field">
      <label for="${id}">Username</label>
      <input
        id="${id}"
        type="text"
        name="username"
        autocomplete="username"
        autocorrect="off"
        autocapitalize="none"
        spellcheck="false"
        enterkeyhint="next"
        required
        maxlength="50"
      />
    </div>
  `;
}

export function PasswordField(
  id: string,
  autocomplete: "current-password" | "new-password",
) {
  return html`
    <div class="field">
      <label for="${id}">Password</label>
      <input
        id="${id}"
        type="password"
        name="password"
        autocomplete="${autocomplete}"
        enterkeyhint="done"
        required
        maxlength="100"
      />
    </div>
  `;
}
