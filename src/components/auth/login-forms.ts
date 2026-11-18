import { html, raw } from "hono/html";
import { PasswordField, UsernameField } from "./fields";

export type LoginFormOptions = {
  idPrefix?: string;
  loginTitle?: string;
  /** Datastar local signal name, e.g. `_orderAuthMode`. */
  modeSignal?: string;
  error?: string;
};

/** Convert camelCase signal name to Datastar kebab attribute key. */
function signalKebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

export function LoginFormFragment(opts: LoginFormOptions | string = {}) {
  // Back-compat: callers that passed `error` as a string still work.
  const options: LoginFormOptions =
    typeof opts === "string" ? { error: opts } : opts;

  const idPrefix = options.idPrefix ?? "order";
  const loginTitle = options.loginTitle ?? "Log in to place an order";
  const modeSignal = options.modeSignal ?? "_orderAuthMode";
  const error = options.error;
  const signalAttr = signalKebab(modeSignal);
  const loginTitleId = `${idPrefix}-login-title`;
  const signupTitleId = `${idPrefix}-signup-title`;

  return html`
    <div
      class="login-block"
      ${raw(`data-signals:${signalAttr}="'login'"`)}
    >
      <div
        class="auth-mode"
        ${raw(`data-show="$${modeSignal} === 'login'"`)}
      >
        <p class="auth-title" id="${loginTitleId}">${loginTitle}</p>
        ${error ? html`<p class="form-error" role="alert">${error}</p>` : html``}
        <form
          method="post"
          action="/auth/login"
          class="auth-form"
          aria-labelledby="${loginTitleId}"
        >
          ${UsernameField(`${idPrefix}-login-username`)}
          ${PasswordField(`${idPrefix}-login-password`, "current-password")}
          <button type="submit" class="btn-primary">Log in</button>
        </form>
        <button
          type="button"
          class="auth-switch"
          ${raw(`data-on:click="$${modeSignal} = 'signup'"`)}
        >
          Create a new account
        </button>
      </div>
      <div
        class="auth-mode"
        ${raw(`data-show="$${modeSignal} === 'signup'"`)}
        style="display: none"
      >
        <p class="auth-title" id="${signupTitleId}">Create account</p>
        <form
          method="post"
          action="/auth/signup"
          class="auth-form"
          aria-labelledby="${signupTitleId}"
        >
          ${UsernameField(`${idPrefix}-signup-username`)}
          ${PasswordField(`${idPrefix}-signup-password`, "new-password")}
          <button type="submit" class="btn-primary">Create account</button>
        </form>
        <button
          type="button"
          class="auth-switch"
          ${raw(`data-on:click="$${modeSignal} = 'login'"`)}
        >
          Already have an account? Log in
        </button>
      </div>
    </div>
  `;
}
