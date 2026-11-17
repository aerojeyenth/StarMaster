import type { Context, Next } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { createHash, randomBytes } from "node:crypto";
import {
  createSession,
  deleteSession,
  findUserById,
  findUserByUsername,
  getSessionUserId,
  insertUser,
  type User,
} from "../db/queries";

export type AuthUser = User;

const SESSION_COOKIE = "session";
const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

export type AppVariables = {
  user: AuthUser | null;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, { algorithm: "bcrypt", cost: 10 });
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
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

  const userId = getSessionUserId(hashToken(token), Date.now());
  if (!userId) return null;

  return findUserById(userId);
}

export async function authMiddleware(c: Context, next: Next) {
  c.set("user", getUserFromRequest(c));
  await next();
}

export async function registerUser(
  username: string,
  password: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const trimmed = username.trim();
  if (trimmed.length < 2 || trimmed.length > 50) {
    return { ok: false, error: "Username must be 2–50 characters." };
  }
  if (password.length < 4 || password.length > 100) {
    return { ok: false, error: "Password must be 4–100 characters." };
  }
  if (findUserByUsername(trimmed)) {
    return { ok: false, error: "Username already taken." };
  }

  const passwordHash = await hashPassword(password);
  const user = insertUser(trimmed, passwordHash);
  return { ok: true, user };
}

export async function authenticateUser(
  username: string,
  password: string,
): Promise<{ ok: true; user: AuthUser } | { ok: false; error: string }> {
  const user = findUserByUsername(username.trim());
  if (!user) {
    return { ok: false, error: "Invalid username or password." };
  }
  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    return { ok: false, error: "Invalid username or password." };
  }
  return { ok: true, user };
}

export function parseAnonCart(
  raw: string | undefined | null,
): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: Record<string, number> = {};
    for (const [slug, qty] of Object.entries(parsed as Record<string, unknown>)) {
      const n = Number(qty);
      if (typeof slug === "string" && slug.length > 0 && Number.isFinite(n) && n > 0) {
        out[slug] = Math.min(99, Math.floor(n));
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function setClearAnonCartFlag(c: Context) {
  setCookie(c, "clear_anon_cart", "1", {
    httpOnly: false,
    sameSite: "Lax",
    path: "/",
    maxAge: 60,
  });
}
