import { db } from "./client";

export type Collection = {
  id: number;
  name: string;
  slug: string;
};

export type Category = {
  slug: string;
  name: string;
  collection_id: number;
  image_url: string | null;
  product_count: number;
};

export type Subcollection = {
  id: number;
  name: string;
  category_slug: string;
};

export type Subcategory = {
  slug: string;
  name: string;
  subcollection_id: number;
  image_url: string | null;
  product_count: number;
};

export type Product = {
  slug: string;
  name: string;
  description: string;
  price: number;
  subcategory_slug: string;
  category_slug: string | null;
  image_url: string | null;
};

export type User = {
  id: number;
  username: string;
  password_hash: string;
  created_at: string;
  is_guest: boolean;
  tab_id: string | null;
};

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

export type CartLine = Product & {
  quantity: number;
};

export type OrderRow = {
  id: number;
  po_number: string;
  user_id: number;
  total_cents: number;
  created_at: string;
};

export type OrderItemRow = {
  id: number;
  order_id: number;
  product_slug: string;
  product_name: string;
  category_slug: string;
  subcategory_slug: string;
  image_url: string | null;
  unit_price_cents: number;
  quantity: number;
};

export type OrderHistoryRow = OrderItemRow & {
  po_number: string;
  created_at: string;
};

const qCollections = db.query<Collection, []>(
  `SELECT id, name, slug FROM collections ORDER BY name ASC`,
);

const qCategoriesByCollection = db.query<Category, [number]>(
  `SELECT slug, name, collection_id, image_url, product_count
   FROM categories WHERE collection_id = ? ORDER BY name ASC`,
);

const qAllCollectionsWithCategories = db.query<
  Category & { collection_name: string; collection_slug: string },
  []
>(
  `SELECT c.slug, c.name, c.collection_id, c.image_url, c.product_count,
          col.name AS collection_name, col.slug AS collection_slug
   FROM categories c
   JOIN collections col ON col.id = c.collection_id
   ORDER BY col.name ASC, c.name ASC`,
);

const qCollectionBySlug = db.query<Collection, [string]>(
  `SELECT id, name, slug FROM collections WHERE slug = ?`,
);

const qCategoryBySlug = db.query<Category, [string]>(
  `SELECT slug, name, collection_id, image_url, product_count
   FROM categories WHERE slug = ?`,
);

const qSubcollectionsByCategory = db.query<Subcollection, [string]>(
  `SELECT id, name, category_slug FROM subcollections
   WHERE category_slug = ? ORDER BY name ASC`,
);

const qSubcategoriesBySubcollection = db.query<Subcategory, [number]>(
  `SELECT slug, name, subcollection_id, image_url, product_count
   FROM subcategories WHERE subcollection_id = ? ORDER BY name ASC`,
);

const qSubcategoryBySlug = db.query<Subcategory, [string]>(
  `SELECT slug, name, subcollection_id, image_url, product_count
   FROM subcategories WHERE slug = ?`,
);

const qProductsBySubcategory = db.query<Product, [string]>(
  `SELECT slug, name, description, price, subcategory_slug, category_slug, image_url
   FROM products WHERE subcategory_slug = ? ORDER BY slug ASC`,
);

const qProductBySlug = db.query<Product, [string]>(
  `SELECT slug, name, description, price, subcategory_slug, category_slug, image_url
   FROM products WHERE slug = ?`,
);

const qProductCount = db.query<{ count: number }, []>(
  `SELECT COUNT(*) AS count FROM products`,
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

const USER_COLS =
  `id, username, password_hash, created_at, is_guest, tab_id` as const;

const qUserByUsername = db.query<UserRow, [string]>(
  `SELECT ${USER_COLS} FROM users WHERE username = ?`,
);

const qUserById = db.query<UserRow, [number]>(
  `SELECT ${USER_COLS} FROM users WHERE id = ?`,
);

const qUserByTabId = db.query<UserRow, [string]>(
  `SELECT ${USER_COLS} FROM users WHERE tab_id = ?`,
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

const qCartLinesForUser = db.query<
  { product_slug: string; quantity: number },
  [number]
>(`SELECT product_slug, quantity FROM cart_items WHERE user_id = ?`);

const qCreateSession = db.query(
  `INSERT INTO sessions(token_hash, user_id, expires_at, created_at) VALUES(?, ?, ?, ?)`,
);

const qDeleteSession = db.query(`DELETE FROM sessions WHERE token_hash = ?`);

const qSessionUser = db.query<{ user_id: number }, [string, number]>(
  `SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?`,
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

const qRemoveCartItem = db.query(
  `DELETE FROM cart_items WHERE user_id = ? AND product_slug = ?`,
);

const qClearCart = db.query(`DELETE FROM cart_items WHERE user_id = ?`);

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

const qOrderHistory = db.query<OrderHistoryRow, [number]>(
  `SELECT oi.id, oi.order_id, oi.product_slug, oi.product_name, oi.category_slug,
          oi.subcategory_slug, oi.image_url, oi.unit_price_cents, oi.quantity,
          o.po_number, o.created_at
   FROM order_items oi
   JOIN orders o ON o.id = oi.order_id
   WHERE o.user_id = ?
   ORDER BY o.created_at DESC, oi.id ASC`,
);

export function getCollections(): Collection[] {
  return qCollections.all();
}

export function getHomeCatalog(): {
  collections: Array<{
    name: string;
    slug: string;
    categories: Category[];
  }>;
  productCount: number;
} {
  const rows = qAllCollectionsWithCategories.all();
  const map = new Map<
    string,
    { name: string; slug: string; categories: Category[] }
  >();

  for (const row of rows) {
    let entry = map.get(row.collection_slug);
    if (!entry) {
      entry = {
        name: row.collection_name,
        slug: row.collection_slug,
        categories: [],
      };
      map.set(row.collection_slug, entry);
    }
    entry.categories.push({
      slug: row.slug,
      name: row.name,
      collection_id: row.collection_id,
      image_url: row.image_url,
      product_count: row.product_count,
    });
  }

  return {
    collections: [...map.values()],
    productCount: qProductCount.get()?.count ?? 0,
  };
}

export function getCollectionDetails(slug: string) {
  const collection = qCollectionBySlug.get(slug);
  if (!collection) return null;
  return {
    collection,
    categories: qCategoriesByCollection.all(collection.id),
  };
}

export function getCategoryDetails(slug: string) {
  const category = qCategoryBySlug.get(slug);
  if (!category) return null;

  const subcollections = qSubcollectionsBySubcollectionSafe(category.slug);
  return { category, subcollections };
}

function qSubcollectionsBySubcollectionSafe(categorySlug: string) {
  const subs = qSubcollectionsByCategory.all(categorySlug);
  return subs.map((sub) => ({
    ...sub,
    subcategories: qSubcategoriesBySubcollection.all(sub.id),
  }));
}

export function getSubcategoryDetails(slug: string) {
  const subcategory = qSubcategoryBySlug.get(slug);
  if (!subcategory) return null;
  return {
    subcategory,
    products: qProductsBySubcategory.all(slug),
  };
}

export function getProductDetails(slug: string) {
  return qProductBySlug.get(slug) ?? null;
}

export function getRelatedProducts(subcategorySlug: string, excludeSlug: string) {
  const products = qProductsBySubcategory.all(subcategorySlug);
  const idx = products.findIndex((p) => p.slug === excludeSlug);
  if (idx < 0) return products;
  return [...products.slice(idx + 1), ...products.slice(0, idx)];
}

export function searchProducts(term: string): Product[] {
  const q = term.trim();
  if (!q) return [];

  if (q.length <= 2) {
    return qSearchPrefix.all(`${q}%`);
  }

  const ftsQuery = q
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => `"${token.replace(/"/g, "")}"*`)
    .join(" ");

  if (!ftsQuery) return [];

  try {
    return qSearchFts.all(ftsQuery);
  } catch {
    return qSearchPrefix.all(`${q}%`);
  }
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
  const row = qUserByTabId.get(tabId);
  return row ? mapUser(row) : null;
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
  return mapUser(row);
}

const GUEST_TOUCH_INTERVAL_MS = 60 * 60 * 1000;

/** Bump guest activity, at most once per hour so reads stay write-free. */
export function touchGuestUser(userId: number) {
  qTouchGuest.run(Date.now(), userId, GUEST_TOUCH_INTERVAL_MS);
}

/** Delete guests idle since `cutoff`; carts go via ON DELETE CASCADE. */
export function deleteStaleGuests(cutoff: number): number {
  return qDeleteStaleGuests.run(cutoff).changes;
}

/** Lazy guest identity keyed by client tabId — create once, reuse forever. */
export function findOrCreateGuestByTabId(tabId: string): User {
  const existing = findUserByTabId(tabId);
  if (existing) return existing;

  try {
    return createGuestUser(tabId);
  } catch {
    // Concurrent first cart/SSE: unique tab_id raced; re-read winner.
    const raced = findUserByTabId(tabId);
    if (raced) return raced;
    throw new Error("Failed to create guest user");
  }
}

export function promoteGuestUser(
  userId: number,
  username: string,
  passwordHash: string,
): User {
  const row = qPromoteGuest.get(username, passwordHash, userId);
  if (!row) throw new Error("Failed to promote guest user");
  return mapUser(row);
}

export function deleteUser(userId: number) {
  qDeleteUser.run(userId);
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
}

export function getSessionUserId(tokenHash: string, now: number) {
  return qSessionUser.get(tokenHash, now)?.user_id ?? null;
}

export function getCartCount(userId: number): number {
  return qCartCount.get(userId)?.total ?? 0;
}

export function getDetailedCart(userId: number): CartLine[] {
  return qCartDetailed.all(userId);
}

export function addToCart(userId: number, productSlug: string, qty = 1) {
  qUpsertCartItem.run(userId, productSlug, qty, Date.now());
}

export function removeFromCart(userId: number, productSlug: string) {
  qRemoveCartItem.run(userId, productSlug);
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

export function getOrderHistory(userId: number): OrderHistoryRow[] {
  return qOrderHistory.all(userId);
}
