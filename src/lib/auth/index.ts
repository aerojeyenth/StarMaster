import type { Context, Next } from "hono";
import { getCookie } from "hono/cookie";
import {
  isValidPageInstanceId,
  isValidTabId,
  readDatastarSignals,
  setTabCookie,
  startGuestCleanup,
} from "./cart-principal";
import { getUserFromRequest } from "./session";

export {
  cartOwnerForRead,
  cartOwnerForWrite,
  cartStreamKeyFromContext,
  ensureTabId,
  findGuestForRequest,
  isValidPageInstanceId,
  isValidTabId,
  mintPageInstanceId,
  pageStreamKeyFromContext,
  readDatastarPageInstanceId,
  readDatastarSignals,
  readDatastarTabId,
  setTabCookie,
  startGuestCleanup,
  tabStreamKeyFromContext,
} from "./cart-principal";

export {
  authenticateUser,
  hashPassword,
  isRegisteredUser,
  registerUser,
  validatePassword,
  validateUsername,
} from "./credentials";
export { createUserSession, destroySession, setSessionCookie } from "./session";
export type { AppVariables, AuthUser } from "./types";

export async function authMiddleware(c: Context, next: Next) {
  if (c.req.path.startsWith("/img/")) {
    c.set("user", null);
    c.set("tabId", "");
    c.set("pageInstanceId", "");
    await next();
    return;
  }

  const user = getUserFromRequest(c);
  c.set("user", user);

  const datastarSignals = await readDatastarSignals(c);

  let tabId = "";
  const cookie = getCookie(c, "tab_id");
  if (isValidTabId(cookie)) {
    tabId = cookie;
  } else if (datastarSignals) {
    const id = datastarSignals.tabId;
    if (typeof id === "string" && isValidTabId(id)) tabId = id;
  }
  if (tabId) setTabCookie(c, tabId);
  c.set("tabId", tabId);

  let pageInstanceId = "";
  if (datastarSignals) {
    const id = datastarSignals.pageInstanceId;
    if (typeof id === "string" && isValidPageInstanceId(id)) pageInstanceId = id;
  }
  c.set("pageInstanceId", pageInstanceId);

  await next();
}
