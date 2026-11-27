import type { Context } from "hono";
import { AuthErrorHtml, AuthErrorSignals } from "@/components/auth/login-forms";
import type { AppVariables } from "@/lib/auth";
import { sseElementPatches } from "@/lib/datastar";
import { escapeHtml } from "@/lib/html";

export function isDatastarRequest(c: Context): boolean {
  return Boolean(c.req.header("Datastar-Request"));
}

function authErrorPage(message: string) {
  return `<!doctype html><html><body><p>${escapeHtml(message)}</p><a href="/order">Back</a></body></html>`;
}

export function authErrorResponse(
  c: Context<{ Variables: AppVariables }>,
  mode: "login" | "signup",
  formPrefix: string,
  message: string,
  status: 400 | 429 = 400,
) {
  if (isDatastarRequest(c)) {
    return sseElementPatches(
      c,
      [AuthErrorHtml(formPrefix, mode, message)],
      AuthErrorSignals(formPrefix),
    );
  }
  return c.html(authErrorPage(message), status);
}

export const AUTH_RATE_LIMIT_MESSAGE = "Too many login attempts. Please try again later.";
