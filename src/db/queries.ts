import {
  getCatalogSnapshot,
  getCategoryTree,
  getSubcategoryBySlug,
  invalidateCatalogCache,
  onCatalogInvalidate,
} from "./catalog-cache";
import { db } from "./client";
import { LruCache } from "./lru";
import type { CartLine, OrderHistoryRow, Product, User } from "./types";

export type {
  CartLine,
  Category,
  Collection,
  OrderHistoryRow,
  OrderItemRow,
  OrderRow,
  Product,
  Subcategory,
  Subcollection,
  User,
} from "./types";

export { invalidateCatalogCache };

type UserRow = {
  id: number;
  username: string;
  password_hash: string;
  created_at: string;
  is_guest: number;
  tab_id: string | null;
};

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    password_hash: row.password_hash,
    created_at: row.created_at,
    is_guest: row.is_guest === 1,
    tab_id: row.tab_id,
  };
}

const RELATED_PRODUCT_LIMIT = 24;
const SEARCH_CACHE_MAX = 10_000;
const PRODUCT_CACHE_MAX = 75_000;
const SESSION_CACHE_MAX = 10_000;
const TAB_USER_CACHE_MAX = 10_000;

const productBySlugCache = new LruCache<string, Product | null>(PRODUCT_CACHE_MAX);
const searchCache = new LruCache<string, Product[]>(SEARCH_CACHE_MAX);

type SessionCacheEntry = { user: User; expiresAt: number };
const sessionUserCache = new LruCache<string, SessionCacheEntry>(SESSION_CACHE_MAX);
const tabUserCache = new LruCache<string, User>(TAB_USER_CACHE_MAX);

onCatalogInvalidate(() => {
  productBySlugCache.clear();
  searchCache.clear();
});

const qProductsBySubcategory = db.query<Product, [string]>(
  `SELECT slug, name, description, price, subcategory_slug, category_slug, image_url
   FROM products WHERE subcategory_slug = ? ORDER BY slug ASC`,
);

const qRelatedProducts = db.query<Product, [string, string, string, number]>(
  `SELECT slug, name, description, price, subcategory_slug, category_slug, image_url
   FROM products
   WHERE subcategory_slug = ?1 AND slug != ?2
   ORDER BY (slug > ?3) DESC, slug ASC
   LIMIT ?4`,
);

const qProductBySlug = db.query<Product, [string]>(
  `SELECT slug, name, description, price, subcategory_slug, category_slug, image_url
   FROM products WHERE slug = ?`,
);

const qSearchPrefix = db.query<Product, [string]>(
  `SELECT slug, name, description, price, subcategory_slug, category_slug, image_url
   FROM products
   WHERE name LIKE ? COLLATE NOCASE
   ORDER BY name ASC
   LIMIT 10`,
);

const qSearchFts = db.query<Product, [string]>(
  `SELECT p.slug, p.name, p.description, p.price, p.subcategory_slug, p.category_slug, p.image_url
   FROM products_fts f
   JOIN products p ON p.rowid = f.rowid
   WHERE products_fts MATCH ?
   LIMIT 10`,
);

const USER_COLS = `id, username, password_hash, created_at, is_guest, tab_id` as const;

const qUserByUsername = db.query<UserRow, [string]>(
  `SELECT ${USER_COLS} FROM users WHERE username = ?`,
);

const qUserById = db.query<UserRow, [number]>(`SELECT ${USER_COLS} FROM users WHERE id = ?`);

const qUserByTabId = db.query<UserRow, [string]>(`SELECT ${USER_COLS} FROM users WHERE tab_id = ?`);

const qCountRegisteredUsers = db.query<{ n: number }, []>(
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

const qCartLinesForUser = db.query<{ product_slug: string; quantity: number }, [number]>(
  `SELECT product_slug, quantity FROM cart_items WHERE user_id = ?`,
);

const qCreateSession = db.query(
  `INSERT INTO sessions(token_hash, user_id, expires_at, created_at) VALUES(?, ?, ?, ?)`,
);

const qDeleteSession = db.query(`DELETE FROM sessions WHERE token_hash = ?`);

const qSessionUser = db.query<{ user_id: number }, [string, number]>(
  `SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?`,
);

const qSessionWithUser = db.query<UserRow & { expires_at: number }, [string, number]>(
  `SELECT u.id, u.username, u.password_hash, u.created_at, u.is_guest, u.tab_id,
          s.expires_at
   FROM sessions s
   JOIN users u ON u.id = s.user_id
   WHERE s.token_hash = ? AND s.expires_at > ?`,
);

const qCartCount = db.query<{ total: number }, [number]>(
  `SELECT COALESCE(SUM(quantity), 0) AS total FROM cart_items WHERE user_id = ?`,
);

const qCartDetailed = db.query<CartLine, [number]>(
  `SELECT p.slug, p.name, p.description, p.price, p.subcategory_slug, p.category_slug,
          p.image_url, c.quantity
   FROM cart_items c
   JOIN products p ON p.slug = c.product_slug
   WHERE c.user_id = ?
   ORDER BY c.updated_at DESC`,
);

const qUpsertCartItem = db.query(
  `INSERT INTO cart_items(user_id, product_slug, quantity, updated_at)
   VALUES(?, ?, ?, ?)
   ON CONFLICT(user_id, product_slug) DO UPDATE SET
     quantity = cart_items.quantity + excluded.quantity,
     updated_at = excluded.updated_at`,
);

const qRemoveCartItem = db.query(`DELETE FROM cart_items WHERE user_id = ? AND product_slug = ?`);

const qCartItemQuantity = db.query<{ quantity: number }, [number, string]>(
  `SELECT quantity FROM cart_items WHERE user_id = ? AND product_slug = ?`,
);

const qSetCartItemQuantity = db.query(
  `UPDATE cart_items SET quantity = ? WHERE user_id = ? AND product_slug = ?`,
);

const qClearCart = db.query(`DELETE FROM cart_items WHERE user_id = ?`);

export const CART_QUANTITY_MAX = 99;

const qInsertOrder = db.query<{ id: number }, [string, number, number]>(
  `INSERT INTO orders(po_number, user_id, total_cents) VALUES(?, ?, ?)
   RETURNING id`,
);

const qInsertOrderItem = db.query(
  `INSERT INTO order_items(
     order_id, product_slug, product_name, category_slug, subcategory_slug,
     image_url, unit_price_cents, quantity
   ) VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
);

const qCountUserOrders = db.query<{ n: number }, [number]>(
  `SELECT COUNT(*) AS n FROM orders WHERE user_id = ?`,
);

const qOrderIdsPage = db.query<{ id: number }, [number, number, number]>(
  `SELECT id FROM orders WHERE user_id = ?
   ORDER BY created_at DESC
   LIMIT ? OFFSET ?`,
);

export function getCollections() {
  return getCatalogSnapshot().collections;
}

export function getHomeCatalog() {
  const snap = getCatalogSnapshot();
  return {
    collections: snap.homeCollections,
    productCount: snap.productCount,
  };
}

export function getCollectionDetails(slug: string) {
  const snap = getCatalogSnapshot();
  const collection = snap.collectionsBySlug.get(slug);
  if (!collection) return null;
  return {
    collection,
    categories: snap.categoriesByCollectionId.get(collection.id) ?? [],
  };
}

export function getCategoryDetails(slug: string) {
  const snap = getCatalogSnapshot();
  const category = snap.categoriesBySlug.get(slug);
  if (!category) return null;
  return {
    category,
    subcollections: getCategoryTree(slug),
  };
}

export function getSubcategoryDetails(slug: string) {
  const subcategory = getSubcategoryBySlug(slug);
  if (!subcategory) return null;
  return {
    subcategory,
    products: qProductsBySubcategory.all(slug),
  };
}

export function getProductDetails(slug: string) {
  const cached = productBySlugCache.get(slug);
  if (cached !== undefined) return cached;

  const product = qProductBySlug.get(slug) ?? null;
  productBySlugCache.set(slug, product);
  return product;
}

/** Related products in the same subcategory, rotated after `excludeSlug`, capped. */
export function getRelatedProducts(subcategorySlug: string, excludeSlug: string) {
  return qRelatedProducts.all(subcategorySlug, excludeSlug, excludeSlug, RELATED_PRODUCT_LIMIT);
}

export function searchProducts(term: string): Product[] {
  const q = term.trim();
  if (!q) return [];

  const cacheKey = q.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  let results: Product[];
  if (q.length <= 2) {
    results = qSearchPrefix.all(`${q}%`);
  } else {
    const ftsQuery = q
      .split(/\s+/)
      .filter(Boolean)
      .map((token) => `"${token.replace(/"/g, "")}"*`)
      .join(" ");

    if (!ftsQuery) {
      results = [];
    } else {
      try {
        results = qSearchFts.all(ftsQuery);
      } catch {
        results = qSearchPrefix.all(`${q}%`);
      }
    }
  }

  searchCache.set(cacheKey, results);
  return results;
}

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
  // Guests never sign in with a password; promote/signup sets a real hash later.
  const row = qInsertGuestUser.get(`guest_${tabId}`, "", tabId, Date.now());
  if (!row) throw new Error("Failed to create guest user");
  const user = mapUser(row);
  tabUserCache.set(tabId, user);
  return user;
}

const GUEST_TOUCH_INTERVAL_MS = 60 * 60 * 1000;

/** Bump guest activity, at most once per hour so reads stay write-free. */
export function touchGuestUser(userId: number) {
  qTouchGuest.run(Date.now(), userId, GUEST_TOUCH_INTERVAL_MS);
}

/** Delete guests idle since `cutoff`; carts go via ON DELETE CASCADE. */
export function deleteStaleGuests(cutoff: number): number {
  const changes = qDeleteStaleGuests.run(cutoff).changes;
  if (changes > 0) {
    tabUserCache.clear();
    sessionUserCache.clear();
  }
  return changes;
}

/** Lazy guest identity keyed by client tabId — create once, reuse forever. */
export function findOrCreateGuestByTabId(tabId: string): User {
  const existing = findUserByTabId(tabId);
  if (existing) return existing;

  try {
    return createGuestUser(tabId);
  } catch {
    // Concurrent first cart/SSE: unique tab_id raced; re-read winner.
    tabUserCache.delete(tabId);
    const raced = findUserByTabId(tabId);
    if (raced) return raced;
    throw new Error("Failed to create guest user");
  }
}

export function promoteGuestUser(userId: number, username: string, passwordHash: string): User {
  const prior = findUserById(userId);
  if (prior?.tab_id) tabUserCache.delete(prior.tab_id);

  const row = qPromoteGuest.get(username, passwordHash, userId);
  if (!row) throw new Error("Failed to promote guest user");
  const user = mapUser(row);
  sessionUserCache.clear();
  return user;
}

export function deleteUser(userId: number) {
  const prior = findUserById(userId);
  if (prior?.tab_id) tabUserCache.delete(prior.tab_id);
  qDeleteUser.run(userId);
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

/** Resolve session + user in one query, with an in-process LRU until expiry. */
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

export function getCartCount(userId: number): number {
  return qCartCount.get(userId)?.total ?? 0;
}

export function getDetailedCart(userId: number): CartLine[] {
  return qCartDetailed.all(userId);
}

/** Single cart read: lines plus derived quantity total. */
export function getCartSummary(userId: number): {
  count: number;
  lines: CartLine[];
} {
  const lines = getDetailedCart(userId);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  return { count, lines };
}

export function addToCart(userId: number, productSlug: string, qty = 1) {
  qUpsertCartItem.run(userId, productSlug, qty, Date.now());
}

export function removeFromCart(userId: number, productSlug: string) {
  qRemoveCartItem.run(userId, productSlug);
}

/** Returns false when the line was missing or the quantity did not change (at max). */
export function adjustCartQuantity(userId: number, productSlug: string, delta: number): boolean {
  const row = qCartItemQuantity.get(userId, productSlug);
  if (!row) return false;

  const next = row.quantity + delta;
  if (next <= 0) {
    removeFromCart(userId, productSlug);
    return true;
  }

  const quantity = Math.min(next, CART_QUANTITY_MAX);
  if (quantity === row.quantity) return false;

  qSetCartItemQuantity.run(quantity, userId, productSlug);
  return true;
}

export function clearCart(userId: number) {
  qClearCart.run(userId);
}

export function mergeUserCart(fromUserId: number, toUserId: number) {
  if (fromUserId === toUserId) return;

  const now = Date.now();
  const tx = db.transaction(() => {
    const lines = qCartLinesForUser.all(fromUserId);
    for (const line of lines) {
      qUpsertCartItem.run(toUserId, line.product_slug, line.quantity, now);
    }
    qClearCart.run(fromUserId);
  });
  tx();
}

export function getProductsBySlugs(slugs: string[]): Product[] {
  if (slugs.length === 0) return [];
  const placeholders = slugs.map(() => "?").join(",");
  return db
    .query<Product, string[]>(
      `SELECT slug, name, description, price, subcategory_slug, category_slug, image_url
       FROM products WHERE slug IN (${placeholders})`,
    )
    .all(...slugs);
}

export function placeOrder(userId: number): {
  poNumber: string;
  orderId: number;
} {
  const cart = getDetailedCart(userId);
  if (cart.length === 0) {
    throw new Error("Cart is empty");
  }

  const totalCents = cart.reduce(
    (sum, item) => sum + Math.round(item.price * 100) * item.quantity,
    0,
  );

  const date = new Date();
  const ymd = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const poNumber = `PO-${ymd}-${suffix}`;

  const tx = db.transaction(() => {
    const order = qInsertOrder.get(poNumber, userId, totalCents);
    if (!order) throw new Error("Failed to create order");

    for (const item of cart) {
      qInsertOrderItem.run(
        order.id,
        item.slug,
        item.name,
        item.category_slug ?? "",
        item.subcategory_slug,
        item.image_url,
        Math.round(item.price * 100),
        item.quantity,
      );
    }

    qClearCart.run(userId);
    return order.id;
  });

  const orderId = tx();
  return { poNumber, orderId };
}

export function countUserOrders(userId: number): number {
  return qCountUserOrders.get(userId)?.n ?? 0;
}

/** Paginated order history: `orderOffset` skips whole orders; `limit` must be 5, 10, or 15. */
export function getOrderHistoryPage(
  userId: number,
  orderOffset: number,
  limit: number,
): OrderHistoryRow[] {
  const safeLimit = limit === 10 || limit === 15 ? limit : 5;
  const safeOffset = Math.max(0, Math.floor(orderOffset) || 0);
  const orderIds = qOrderIdsPage.all(userId, safeLimit, safeOffset).map((row) => row.id);
  if (orderIds.length === 0) return [];

  const placeholders = orderIds.map(() => "?").join(",");
  const sql = `SELECT oi.id, oi.order_id, oi.product_slug, oi.product_name, oi.category_slug,
          oi.subcategory_slug, oi.image_url, oi.unit_price_cents, oi.quantity,
          o.po_number, o.created_at
   FROM order_items oi
   JOIN orders o ON o.id = oi.order_id
   WHERE o.user_id = ? AND o.id IN (${placeholders})
   ORDER BY o.created_at DESC, oi.id ASC`;

  return db.query<OrderHistoryRow, [number, ...number[]]>(sql).all(userId, ...orderIds);
}
