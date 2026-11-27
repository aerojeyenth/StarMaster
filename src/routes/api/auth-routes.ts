import type { Context } from "hono";
import { Hono } from "hono";
import {
  AuthErrorHtml,
  AuthErrorSignals,
  AuthNavHtml,
  safeFormPrefix,
} from "@/components/auth/login-forms";
import { liveCartBadgePatch } from "@/components/cart/cart-badge";
import {
  deleteUser,
  findUserByUsername,
  getCartCount,
  mergeUserCart,
  promoteGuestUser,
} from "@/db/queries";
import {
  type AppVariables,
  authenticateUser,
  createUserSession,
  destroySession,
  findGuestForRequest,
  hashPassword,
  registerUser,
  setSessionCookie,
  validatePassword,
  validateUsername,
} from "@/lib/auth";
import { pushToUser, sseElementPatches } from "@/lib/datastar";
import { createRateLimiter } from "@/lib/rate-limit";
import { authRedirectTarget } from "@/lib/validate";
import { AUTH_RATE_LIMIT_MESSAGE, authErrorResponse, isDatastarRequest } from "./_shared";

export const authRoutes = new Hono<{ Variables: AppVariables }>();

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: AUTH_RATE_LIMIT_MESSAGE,
  onLimit: async (c) => {
    if (!isDatastarRequest(c)) return null;
    const mode = c.req.path.endsWith("/signup") ? "signup" : "login";
    let formPrefix = "order";
    try {
      const body = await c.req.parseBody();
      formPrefix = safeFormPrefix(String(body.formPrefix ?? ""));
    } catch {
      /* use default */
    }
    return sseElementPatches(
      c,
      [AuthErrorHtml(formPrefix, mode, AUTH_RATE_LIMIT_MESSAGE)],
      AuthErrorSignals(formPrefix),
    );
  },
});

async function handleAuth(c: Context<{ Variables: AppVariables }>, mode: "login" | "signup") {
  const body = await c.req.parseBody();
  const username = String(body.username ?? "");
  const password = String(body.password ?? "");
  const formPrefix = safeFormPrefix(String(body.formPrefix ?? ""));
  const guest = findGuestForRequest(c);
  const redirectTo = authRedirectTarget(String(body.returnTo ?? ""), c.req.header("referer"));
  const datastar = isDatastarRequest(c);

  const fail = (message: string) => authErrorResponse(c, mode, formPrefix, message);

  const succeed = async (userId: number) => {
    await pushToUser(userId, [liveCartBadgePatch(getCartCount(userId))]);
    if (datastar) {
      return sseElementPatches(c, [AuthNavHtml(formPrefix, redirectTo)]);
    }
    return c.redirect(redirectTo, 303);
  };

  if (mode === "signup" && guest) {
    const name = validateUsername(username);
    if (!name.ok) return fail(name.error);
    const pw = validatePassword(password);
    if (!pw.ok) return fail(pw.error);
    if (findUserByUsername(name.username)) {
      return fail("Username already taken.");
    }

    const passwordHash = await hashPassword(password);
    const user = promoteGuestUser(guest.id, name.username, passwordHash);
    const token = createUserSession(user.id);
    setSessionCookie(c, token);
    c.set("user", user);

    return succeed(user.id);
  }

  const result =
    mode === "signup"
      ? await registerUser(username, password)
      : await authenticateUser(username, password);

  if (!result.ok) {
    return fail(result.error);
  }

  if (guest && guest.id !== result.user.id) {
    mergeUserCart(guest.id, result.user.id);
    deleteUser(guest.id);
  }

  const token = createUserSession(result.user.id);
  setSessionCookie(c, token);

  return succeed(result.user.id);
}

authRoutes.post("/auth/login", authRateLimit, (c) => handleAuth(c, "login"));
authRoutes.post("/auth/signup", authRateLimit, (c) => handleAuth(c, "signup"));

authRoutes.post("/auth/logout", (c) => {
  destroySession(c);
  return c.redirect("/", 303);
});
