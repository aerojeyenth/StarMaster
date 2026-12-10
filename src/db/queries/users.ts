import { LRU_MAX_ENTRIES } from "../cache-limits";
import { db, dbRead } from "../client";
import { LruCache } from "../lru";
import type { User } from "../types";
import { clearSessionUserCache } from "./sessions";
import { mapUser, USER_COLS, type UserRow } from "./user-map";

const tabUserCache = new LruCache<string, User>(LRU_MAX_ENTRIES.tabUser);
/** In-memory throttle so we skip issuing guest touch UPDATEs that the SQL throttle would no-op. */
const guestTouchMemory = new Map<number, number>();

const qUserByUsername = dbRead.query<UserRow, [string]>(
  `SELECT ${USER_COLS} FROM users WHERE username = ?`,
);

const qUserById = dbRead.query<UserRow, [number]>(`SELECT ${USER_COLS} FROM users WHERE id = ?`);

const qUserByTabId = dbRead.query<UserRow, [string]>(
  `SELECT ${USER_COLS} FROM users WHERE tab_id = ?`,
);

const qCountRegisteredUsers = dbRead.query<{ n: number }, []>(
  `SELECT COUNT(*) AS n FROM users WHERE is_guest = 0`,
);

const qInsertUser = db.query<UserRow, [string, string]>(
  `INSERT INTO users(username, password_hash, is_guest, tab_id) VALUES(?, ?, 0, NULL)
   RETURNING ${USER_COLS}`,
);

const qInsertGuestUser = db.query<UserRow, [string, string, string, number]>(
  `INSERT INTO users(username, password_hash, is_guest, tab_id, last_seen_at)
   VALUES(?, ?, 1, ?, ?)
   RETURNING ${USER_COLS}`,
);

const qTouchGuest = db.query<never, [number, number, number]>(
  `UPDATE users SET last_seen_at = ?1
   WHERE id = ?2 AND is_guest = 1
     AND (last_seen_at IS NULL OR last_seen_at < ?1 - ?3)`,
);

const qDeleteStaleGuests = db.query<never, [number]>(
  `DELETE FROM users WHERE is_guest = 1 AND last_seen_at < ?`,
);

const qPromoteGuest = db.query<UserRow, [string, string, number]>(
  `UPDATE users
   SET username = ?, password_hash = ?, is_guest = 0, tab_id = NULL
   WHERE id = ? AND is_guest = 1
   RETURNING ${USER_COLS}`,
);

const qDeleteUser = db.query(`DELETE FROM users WHERE id = ?`);

/** Keep last_seen fresh enough for 7d stale cleanup without writing on every cart action. */
const GUEST_TOUCH_INTERVAL_MS = 24 * 60 * 60 * 1000;

export function findUserByUsername(username: string) {
  const row = qUserByUsername.get(username);
  return row ? mapUser(row) : null;
}

export function findUserById(id: number) {
  const row = qUserById.get(id);
  return row ? mapUser(row) : null;
}

export function findUserByTabId(tabId: string) {
  const cached = tabUserCache.get(tabId);
  if (cached) return cached;

  const row = qUserByTabId.get(tabId);
  if (!row) return null;
  const user = mapUser(row);
  tabUserCache.set(tabId, user);
  return user;
}

export function countRegisteredUsers(): number {
  return qCountRegisteredUsers.get()?.n ?? 0;
}

export function insertUser(username: string, passwordHash: string): User {
  const row = qInsertUser.get(username, passwordHash);
  if (!row) throw new Error("Failed to create user");
  return mapUser(row);
}

export function createGuestUser(tabId: string): User {
  const row = qInsertGuestUser.get(`guest_${tabId}`, "", tabId, Date.now());
  if (!row) throw new Error("Failed to create guest user");
  const user = mapUser(row);
  tabUserCache.set(tabId, user);
  return user;
}

export function touchGuestUser(userId: number) {
  const now = Date.now();
  const last = guestTouchMemory.get(userId);
  if (last != null && now - last < GUEST_TOUCH_INTERVAL_MS) return;
  guestTouchMemory.set(userId, now);
  qTouchGuest.run(now, userId, GUEST_TOUCH_INTERVAL_MS);
}

export function deleteStaleGuests(cutoff: number): number {
  const changes = qDeleteStaleGuests.run(cutoff).changes;
  if (changes > 0) {
    tabUserCache.clear();
    guestTouchMemory.clear();
    clearSessionUserCache();
  }
  return changes;
}

export function findOrCreateGuestByTabId(tabId: string): User {
  const existing = findUserByTabId(tabId);
  if (existing) return existing;

  try {
    return createGuestUser(tabId);
  } catch {
    tabUserCache.delete(tabId);
    const raced = findUserByTabId(tabId);
    if (raced) return raced;
    throw new Error("Failed to create guest user");
  }
}

export function promoteGuestUser(userId: number, username: string, passwordHash: string): User {
  const prior = findUserById(userId);
  if (prior?.tab_id) tabUserCache.delete(prior.tab_id);
  guestTouchMemory.delete(userId);

  const row = qPromoteGuest.get(username, passwordHash, userId);
  if (!row) throw new Error("Failed to promote guest user");
  const user = mapUser(row);
  clearSessionUserCache();
  return user;
}

export function deleteUser(userId: number) {
  const prior = findUserById(userId);
  if (prior?.tab_id) tabUserCache.delete(prior.tab_id);
  guestTouchMemory.delete(userId);
  qDeleteUser.run(userId);
  clearSessionUserCache();
}
