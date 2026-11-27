import { randomBytes } from "node:crypto";
import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import {
  deleteStaleGuests,
  findOrCreateGuestByTabId,
  findUserByTabId,
  touchGuestUser,
} from "@/db/queries";
import { pageStreamKey, type StreamKey, tabStreamKey, userStreamKey } from "@/lib/datastar";
import { isRegisteredUser } from "./credentials";
import type { AppVariables, AuthUser } from "./types";

const TAB_COOKIE = "tab_id";
const SESSION_DAYS = 7;
const TAB_ID_RE = /^[a-f0-9]{32}$/;
const STALE_GUEST_SWEEP_MS = 60 * 60 * 1000;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

export function isValidTabId(value: string | null | undefined): value is string {
  return typeof value === "string" && TAB_ID_RE.test(value);
}

export function isValidPageInstanceId(value: string | null | undefined): value is string {
  return isValidTabId(value);
}

export function mintPageInstanceId(): string {
  return randomBytes(16).toString("hex");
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

export async function readDatastarSignals(c: Context): Promise<Record<string, unknown> | null> {
  const fromQuery = c.req.query("datastar");
  if (fromQuery) {
    try {
      return JSON.parse(fromQuery) as Record<string, unknown>;
    } catch {
      return null;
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
      return null;
    }
  }

  return null;
}

export async function readDatastarTabId(c: Context): Promise<string | null> {
  const signals = await readDatastarSignals(c);
  if (!signals) return null;
  const id = signals.tabId;
  if (typeof id === "string" && isValidTabId(id)) return id;
  return null;
}

export async function readDatastarPageInstanceId(c: Context): Promise<string | null> {
  const signals = await readDatastarSignals(c);
  if (!signals) return null;
  const id = signals.pageInstanceId;
  if (typeof id === "string" && isValidPageInstanceId(id)) return id;
  return null;
}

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

export function tabStreamKeyFromContext(c: Context<{ Variables: AppVariables }>): StreamKey | null {
  const tabId = c.get("tabId");
  return isValidTabId(tabId) ? tabStreamKey(tabId) : null;
}

export function pageStreamKeyFromContext(
  c: Context<{ Variables: AppVariables }>,
): StreamKey | null {
  const pageInstanceId = c.get("pageInstanceId");
  return isValidPageInstanceId(pageInstanceId) ? pageStreamKey(pageInstanceId) : null;
}

export function cartOwnerForRead(c: Context<{ Variables: AppVariables }>): AuthUser | null {
  const user = c.get("user");
  if (isRegisteredUser(user)) return user;
  const tabId = c.get("tabId");
  if (!isValidTabId(tabId)) return null;
  const guest = findUserByTabId(tabId);
  if (guest) touchGuestUser(guest.id);
  return guest;
}

export function cartOwnerForWrite(c: Context<{ Variables: AppVariables }>): AuthUser | null {
  const user = c.get("user");
  if (isRegisteredUser(user)) return user;
  const tabId = c.get("tabId");
  if (!isValidTabId(tabId)) return null;
  const guest = findOrCreateGuestByTabId(tabId);
  touchGuestUser(guest.id);
  return guest;
}

export function findGuestForRequest(c: Context<{ Variables: AppVariables }>): AuthUser | null {
  const tabId = c.get("tabId");
  return isValidTabId(tabId) ? findUserByTabId(tabId) : null;
}

export function startGuestCleanup() {
  const sweep = () => deleteStaleGuests(Date.now() - SESSION_MS);
  sweep();
  setInterval(sweep, STALE_GUEST_SWEEP_MS).unref?.();
}
