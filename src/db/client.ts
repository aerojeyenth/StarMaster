import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { databasePath, isWalBackgroundCheckpointEnabled } from "./checkpoint";
import { instrumentDatabase } from "./timing";

export { databasePath };

mkdirSync(dirname(databasePath), { recursive: true });

export const db = new Database(databasePath, { create: true });
instrumentDatabase(db);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  PRAGMA temp_store = MEMORY;
  PRAGMA mmap_size = 268435456;
  ${isWalBackgroundCheckpointEnabled() ? "PRAGMA wal_autocheckpoint = 0;" : ""}
`);

export function migrate() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS collections (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS categories (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
      image_url TEXT,
      product_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS categories_collection_id_idx
      ON categories(collection_id);

    CREATE TABLE IF NOT EXISTS subcollections (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      category_slug TEXT NOT NULL REFERENCES categories(slug) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS subcollections_category_slug_idx
      ON subcollections(category_slug);

    CREATE TABLE IF NOT EXISTS subcategories (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      subcollection_id INTEGER NOT NULL REFERENCES subcollections(id) ON DELETE CASCADE,
      image_url TEXT,
      product_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS subcategories_subcollection_id_idx
      ON subcategories(subcollection_id);

    CREATE TABLE IF NOT EXISTS products (
      slug TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      price REAL NOT NULL,
      subcategory_slug TEXT NOT NULL REFERENCES subcategories(slug) ON DELETE CASCADE,
      category_slug TEXT,
      image_url TEXT
    );

    CREATE INDEX IF NOT EXISTS products_subcategory_slug_idx
      ON products(subcategory_slug);

    CREATE INDEX IF NOT EXISTS products_subcategory_slug_slug_idx
      ON products(subcategory_slug, slug);

    CREATE INDEX IF NOT EXISTS products_category_slug_idx
      ON products(category_slug);

    CREATE INDEX IF NOT EXISTS products_name_prefix_idx
      ON products(name COLLATE NOCASE);

    CREATE VIRTUAL TABLE IF NOT EXISTS products_fts USING fts5(
      name,
      content='products',
      content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2'
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_guest INTEGER NOT NULL DEFAULT 0,
      tab_id TEXT UNIQUE,
      last_seen_at INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS cart_items (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK(quantity > 0),
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, product_slug)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      po_number TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      total_cents INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS orders_user_id_idx ON orders(user_id);

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_slug TEXT NOT NULL,
      product_name TEXT NOT NULL,
      category_slug TEXT NOT NULL,
      subcategory_slug TEXT NOT NULL,
      image_url TEXT,
      unit_price_cents INTEGER NOT NULL,
      quantity INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS order_items_order_id_idx ON order_items(order_id);

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS image_sources (
      key TEXT PRIMARY KEY,
      url TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS image_sources_url_idx ON image_sources(url);

    CREATE TABLE IF NOT EXISTS wishlist_columns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      position INTEGER NOT NULL,
      is_inbox INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS wishlist_columns_user_id_idx ON wishlist_columns(user_id);

    CREATE TABLE IF NOT EXISTS wishlist_items (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
      column_id INTEGER NOT NULL REFERENCES wishlist_columns(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      added_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, product_slug)
    );

    CREATE INDEX IF NOT EXISTS wishlist_items_column_id_idx ON wishlist_items(column_id);
  `);

  // Migrate existing DBs that predate guest columns.
  const userCols = db
    .query<{ name: string }, []>("PRAGMA table_info(users)")
    .all()
    .map((c) => c.name);
  if (!userCols.includes("is_guest")) {
    db.exec(`ALTER TABLE users ADD COLUMN is_guest INTEGER NOT NULL DEFAULT 0`);
  }
  if (!userCols.includes("tab_id")) {
    db.exec(`ALTER TABLE users ADD COLUMN tab_id TEXT`);
    db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS users_tab_id_uidx ON users(tab_id)`);
  }
  if (!userCols.includes("last_seen_at")) {
    db.exec(`ALTER TABLE users ADD COLUMN last_seen_at INTEGER`);
    // Existing guests get a fresh grace period instead of being purged at once.
    db.query(`UPDATE users SET last_seen_at = ? WHERE is_guest = 1`).run(Date.now());
  }
  db.exec(
    `CREATE INDEX IF NOT EXISTS users_guest_last_seen_idx
     ON users(last_seen_at) WHERE is_guest = 1`,
  );
}

// Ensure schema exists before any prepared statements in queries.ts are compiled.
migrate();

/** Readonly handle for catalog/search so page reads do not serialize behind writers on `db`. */
export const dbRead = new Database(databasePath, { readonly: true });
instrumentDatabase(dbRead);
dbRead.exec(`
  PRAGMA busy_timeout = 5000;
  PRAGMA temp_store = MEMORY;
  PRAGMA mmap_size = 268435456;
`);

const qMeta = dbRead.query<{ value: string }, [string]>("SELECT value FROM meta WHERE key = ?");

export function getMeta(key: string): string | null {
  return qMeta.get(key)?.value ?? null;
}

export function setMeta(key: string, value: string) {
  db.query(
    "INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(key, value);
}

export function isCatalogReady(): boolean {
  const metaCount = getMeta("product_count");
  if (metaCount != null) {
    const n = Number(metaCount);
    return Number.isFinite(n) && n > 0;
  }
  // Pre-meta DBs / mid-seed: fall back to a cheap existence probe.
  const row = dbRead.query<{ ok: number }, []>("SELECT 1 AS ok FROM products LIMIT 1").get();
  return row != null;
}
