import { html, raw } from "hono/html";

export type FieldAria = {
  /** Datastar signal name, e.g. `_orderAuthError`. */
  errorSignal: string;
  /** Error slot element id, e.g. `order-login-error`. */
  errorId: string;
};

function ariaAttrs(aria: FieldAria | undefined) {
  if (!aria) return "";
  const { errorSignal, errorId } = aria;
  return raw(
    `data-attr:aria-invalid="$${errorSignal} ? 'true' : 'false'" data-attr:aria-describedby="$${errorSignal} ? '${errorId}' : ''"`,
  );
}

export function UsernameField(id: string, aria?: FieldAria) {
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
        ${ariaAttrs(aria)}
      />
    </div>
  `;
}

export function PasswordField(
  id: string,
  autocomplete: "current-password" | "new-password",
  aria?: FieldAria,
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
        ${ariaAttrs(aria)}
      />
    </div>
  `;
}
