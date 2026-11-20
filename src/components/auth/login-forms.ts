import { html, raw } from "hono/html";
import { escapeHtml } from "../../lib/html";
import { PasswordField, UsernameField } from "./fields";

export type LoginFormOptions = {
  idPrefix?: string;
  loginTitle?: string;
  /** Datastar local signal name, e.g. `_orderAuthMode`. */
  modeSignal?: string;
};

const FORM_PREFIX_RE = /^[a-zA-Z][a-zA-Z0-9_-]{0,32}$/;

/** Sanitize the client-supplied formPrefix used in element IDs. */
export function safeFormPrefix(value: string | undefined | null): string {
  if (typeof value === "string" && FORM_PREFIX_RE.test(value)) return value;
  return "order";
}

/** Datastar signal flipped true when the server returns an auth error. */
export function authErrorSignalName(formPrefix: string): string {
  return `_${formPrefix}AuthError`;
}

export function AuthErrorHtml(
  formPrefix: string,
  mode: "login" | "signup",
  message: string,
): string {
  const id = `${formPrefix}-${mode}-error`;
  if (!message) return `<div id="${id}" class="form-error" role="alert"></div>`;
  return `<div id="${id}" class="form-error" role="alert">${escapeHtml(message)}</div>`;
}

export function AuthErrorSignals(formPrefix: string): Record<string, boolean> {
  return { [authErrorSignalName(formPrefix)]: true };
}

/** After a successful Datastar auth, navigate without a full form POST page. */
export function AuthNavHtml(formPrefix: string, path: string): string {
  const safePath = path.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `<div id="${formPrefix}-auth-nav" hidden data-init="window.location.assign('${safePath}')"></div>`;
}

/** Convert camelCase signal name to Datastar kebab attribute key. */
function signalKebab(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

export function LoginFormFragment(opts: LoginFormOptions = {}) {
  const idPrefix = opts.idPrefix ?? "order";
  const loginTitle = opts.loginTitle ?? "Log in to place an order";
  const modeSignal = opts.modeSignal ?? "_orderAuthMode";
  const errorSignal = authErrorSignalName(idPrefix);
  const modeAttr = signalKebab(modeSignal);
  const errorAttr = signalKebab(errorSignal);
  const loginTitleId = `${idPrefix}-login-title`;
  const signupTitleId = `${idPrefix}-signup-title`;
  const loginErrorId = `${idPrefix}-login-error`;
  const signupErrorId = `${idPrefix}-signup-error`;
  const loginAria = { errorSignal, errorId: loginErrorId };
  const signupAria = { errorSignal, errorId: signupErrorId };

  return html`
    <div
      class="login-block"
      ${raw(`data-signals:${modeAttr}="'login'"`)}
      ${raw(`data-signals:${errorAttr}="false"`)}
    >
      <div id="${idPrefix}-auth-nav" hidden></div>
      <div
        class="auth-mode"
        ${raw(`data-show="$${modeSignal} === 'login'"`)}
      >
        <p class="auth-title" id="${loginTitleId}">${loginTitle}</p>
        <form
          method="post"
          action="/auth/login"
          class="auth-form"
          aria-labelledby="${loginTitleId}"
          data-on:submit__prevent="@post('/auth/login', { contentType: 'form' })"
        >
          <input type="hidden" name="formPrefix" value="${idPrefix}" />
          <input
            type="hidden"
            name="returnTo"
            data-init="el.value = window.location.pathname"
          />
          ${UsernameField(`${idPrefix}-login-username`, loginAria)}
          ${PasswordField(`${idPrefix}-login-password`, "current-password", loginAria)}
          <div id="${loginErrorId}" class="form-error" role="alert"></div>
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
          data-on:submit__prevent="@post('/auth/signup', { contentType: 'form' })"
        >
          <input type="hidden" name="formPrefix" value="${idPrefix}" />
          <input
            type="hidden"
            name="returnTo"
            data-init="el.value = window.location.pathname"
          />
          ${UsernameField(`${idPrefix}-signup-username`, signupAria)}
          ${PasswordField(`${idPrefix}-signup-password`, "new-password", signupAria)}
          <div id="${signupErrorId}" class="form-error" role="alert"></div>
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
