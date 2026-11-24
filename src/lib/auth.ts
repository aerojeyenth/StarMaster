import { createHash, randomBytes } from "node:crypto";
import type { Context, Next } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { SecureHeadersVariables } from "hono/secure-headers";
import {
  createSession,
  deleteSession,
  deleteStaleGuests,
  findOrCreateGuestByTabId,
  findUserByTabId,
  findUserByUsername,
  getSessionUser,
  insertUser,
  touchGuestUser,
  type User,
} from "../db/queries";
import { type StreamKey, pageStreamKey, tabStreamKey, userStreamKey } from "./datastar";

export type AuthUser = User;

const SESSION_COOKIE = "session";
const TAB_COOKIE = "tab_id";
const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const TAB_ID_RE = /^[a-f0-9]{32}$/;
const USERNAME_RE = /^[a-zA-Z0-9._-]{2,50}$/;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 100;

export type AppVariables = SecureHeadersVariables & {
  user: AuthUser | null;
  tabId: string;
  pageInstanceId: string;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isValidTabId(value: string | null | undefined): value is string {
  return typeof value === "string" && TAB_ID_RE.test(value);
}

export function isValidPageInstanceId(value: string | null | undefined): value is string {
  return isValidTabId(value);
}

/** One per HTML document load; not stored in a cookie. */
export function mintPageInstanceId(): string {
  return randomBytes(16).toString("hex");
}

export async function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, { algorithm: "bcrypt", cost: 10 });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return Bun.password.verify(password, hash);
}

export function setSessionCookie(c: Context, token: string) {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
    secure: process.env.NODE_ENV === "production",
  });
}

export function clearSessionCookie(c: Context) {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

export function setTabCookie(c: Context, tabId: string) {
  setCookie(c, TAB_COOKIE, tabId, {
    httpOnly: false,
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
    secure: process.env.NODE_ENV === "production",
  });
}

export function createUserSession(userId: number): string {
  const token = randomBytes(32).toString("hex");
  const now = Date.now();
  createSession(hashToken(token), userId, now + SESSION_MS, now);
  return token;
}

export function destroySession(c: Context) {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    deleteSession(hashToken(token));
  }
  clearSessionCookie(c);
}

export function getUserFromRequest(c: Context): AuthUser | null {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  return getSessionUser(hashToken(token), Date.now());
}

export async function readDatastarSignals(c: Context): Promise<Record<string, unknown> | null> {
  const fromQuery = c.req.query("datastar");
  if (fromQuery) {
    try {
      return JSON.parse(fromQuery) as Record<string, unknown>;
    } catch {
      // ignore malformed datastar payload
    }
  }

  const contentType = c.req.header("Content-Type") ?? "";
  if (
    c.req.header("Datastar-Request") &&
    contentType.includes("application/json") &&
    c.req.method !== "GET" &&
    c.req.method !== "HEAD"
  ) {
    try {
      return (await c.req.json()) as Record<string, unknown>;
    } catch {
      // body may already be consumed or empty
    }
  }

  return null;
}

/** Read $tabId from a Datastar request (query for GET, JSON body for POST). */
export async function readDatastarTabId(c: Context): Promise<string | null> {
  const signals = await readDatastarSignals(c);
  if (!signals) return null;
  const id = signals.tabId;
  if (typeof id === "string" && isValidTabId(id)) return id;
  return null;
}

/** Read $pageInstanceId from a Datastar request (query for GET, JSON body for POST). */
export async function readDatastarPageInstanceId(c: Context): Promise<string | null> {
  const signals = await readDatastarSignals(c);
  if (!signals) return null;
  const id = signals.pageInstanceId;
  if (typeof id === "string" && isValidPageInstanceId(id)) return id;
  return null;
}

/**
 * HTML identity: reuse tab cookie / generate once. No DB reads or writes.
 * Datastar $tabId is hydrated from this via data-signals:tab-id__ifmissing.
 */
export function ensureTabId(c: Context): string {
  const existing = getCookie(c, TAB_COOKIE);
  if (isValidTabId(existing)) {
    c.set("tabId", existing);
    return existing;
  }

  const tabId = randomBytes(16).toString("hex");
  setTabCookie(c, tabId);
  c.set("tabId", tabId);
  return tabId;
}

export function cartStreamKeyFromContext(
  c: Context<{ Variables: AppVariables }>,
): StreamKey | null {
  const user = c.get("user");
  if (isRegisteredUser(user)) return userStreamKey(user.id);
  const tabId = c.get("tabId");
  return isValidTabId(tabId) ? tabStreamKey(tabId) : null;
}

/** Tab-scoped live channel — never keyed by user id. */
export function tabStreamKeyFromContext(
  c: Context<{ Variables: AppVariables }>,
): StreamKey | null {
  const tabId = c.get("tabId");
  return isValidTabId(tabId) ? tabStreamKey(tabId) : null;
}

/** Page-scoped live channel (search dropdown) — one id per loaded document. */
export function pageStreamKeyFromContext(
  c: Context<{ Variables: AppVariables }>,
): StreamKey | null {
  const pageInstanceId = c.get("pageInstanceId");
  return isValidPageInstanceId(pageInstanceId) ? pageStreamKey(pageInstanceId) : null;
}

/** Cart owner for reads / SSE snapshot; no guest row create. */
export function cartOwnerForRead(c: Context<{ Variables: AppVariables }>): AuthUser | null {
  const user = c.get("user");
  if (isRegisteredUser(user)) return user;
  const tabId = c.get("tabId");
  if (!isValidTabId(tabId)) return null;
  const guest = findUserByTabId(tabId);
  if (guest) touchGuestUser(guest.id);
  return guest;
}

/** Cart owner for mutations; creates the guest row on first write. */
export function cartOwnerForWrite(c: Context<{ Variables: AppVariables }>): AuthUser | null {
  const user = c.get("user");
  if (isRegisteredUser(user)) return user;
  const tabId = c.get("tabId");
  if (!isValidTabId(tabId)) return null;
  const guest = findOrCreateGuestByTabId(tabId);
  touchGuestUser(guest.id);
  return guest;
}

/** Guest currently tied to this tab (no create). Used for login/signup merge. */
export function findGuestForRequest(c: Context<{ Variables: AppVariables }>): AuthUser | null {
  const tabId = c.get("tabId");
  return isValidTabId(tabId) ? findUserByTabId(tabId) : null;
}

const STALE_GUEST_SWEEP_MS = 60 * 60 * 1000;

/** Purge guests idle longer than the tab cookie lifetime, now and hourly. */
export function startGuestCleanup() {
  const sweep = () => deleteStaleGuests(Date.now() - SESSION_MS);
  sweep();
  setInterval(sweep, STALE_GUEST_SWEEP_MS).unref?.();
}

export async function authMiddleware(c: Context, next: Next) {
  // Public cacheable asset — skip session lookup (N images/page would N× SQLite otherwise).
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
  const cookie = getCookie(c, TAB_COOKIE);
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

export function validateUsername(
  username: string,
): { ok: true; username: string } | { ok: false; error: string } {
  const trimmed = username.trim();
  if (!USERNAME_RE.test(trimmed)) {
    return {
      ok: false,
      error: "Username must be 2–50 characters (letters, numbers, ., _, -).",
    };
  }
  return { ok: true, username: trimmed };
}

export function validatePassword(password: string): { ok: true } | { ok: false; error: string } {
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    return {
      ok: false,
      error: `Password must be ${PASSWORD_MIN}–${PASSWORD_MAX} characters.`,
    };
  }
  return { ok: true };
}

export async function registerUser(
  username: string,
  password: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const name = validateUsername(username);
  if (!name.ok) return name;
  const pw = validatePassword(password);
  if (!pw.ok) return pw;
  if (findUserByUsername(name.username)) {
    return { ok: false, error: "Username already taken." };
  }

  const passwordHash = await hashPassword(password);
  const user = insertUser(name.username, passwordHash);
  return { ok: true, user };
}

export async function authenticateUser(
  username: string,
  password: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const user = findUserByUsername(username.trim());
  if (!user || user.is_guest) {
    return { ok: false, error: "Invalid username or password." };
  }
  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    return { ok: false, error: "Invalid username or password." };
  }
  return { ok: true, user };
}

export function isRegisteredUser(user: AuthUser | null | undefined): user is AuthUser {
  return !!user && !user.is_guest;
}
