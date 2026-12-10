import { LRU_MAX_ENTRIES } from "../cache-limits";
import { db, dbRead } from "../client";
import { LruCache } from "../lru";
import type { User } from "../types";
import { mapUser, USER_COLS, type UserRow } from "./user-map";

type SessionCacheEntry = { user: User; expiresAt: number };
const sessionUserCache = new LruCache<string, SessionCacheEntry>(LRU_MAX_ENTRIES.session);

const qCreateSession = db.query(
  `INSERT INTO sessions(token_hash, user_id, expires_at, created_at) VALUES(?, ?, ?, ?)`,
);

const qDeleteSession = db.query(`DELETE FROM sessions WHERE token_hash = ?`);

const qSessionUser = dbRead.query<{ user_id: number }, [string, number]>(
  `SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?`,
);

const qSessionWithUser = dbRead.query<UserRow & { expires_at: number }, [string, number]>(
  `SELECT u.id, u.username, u.password_hash, u.created_at, u.is_guest, u.tab_id,
          s.expires_at
   FROM sessions s
   JOIN users u ON u.id = s.user_id
   WHERE s.token_hash = ? AND s.expires_at > ?`,
);

export function clearSessionUserCache(): void {
  sessionUserCache.clear();
}

export function createSession(
  tokenHash: string,
  userId: number,
  expiresAt: number,
  createdAt: number,
) {
  qCreateSession.run(tokenHash, userId, expiresAt, createdAt);
}

export function deleteSession(tokenHash: string) {
  qDeleteSession.run(tokenHash);
  sessionUserCache.delete(tokenHash);
}

export function getSessionUserId(tokenHash: string, now: number) {
  return qSessionUser.get(tokenHash, now)?.user_id ?? null;
}

export function getSessionUser(tokenHash: string, now: number): User | null {
  const cached = sessionUserCache.get(tokenHash);
  if (cached) {
    if (cached.expiresAt > now) return cached.user;
    sessionUserCache.delete(tokenHash);
  }

  const row = qSessionWithUser.get(tokenHash, now);
  if (!row) return null;

  const user = mapUser(row);
  sessionUserCache.set(tokenHash, { user, expiresAt: row.expires_at });
  return user;
}
