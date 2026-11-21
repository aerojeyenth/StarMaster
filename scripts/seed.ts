/**
 * Stream NextFaster's Postgres dump into bun:sqlite and mirror unique image blobs.
 *
 * Local default source: ../NextFaster/data/data.sql
 * Docker/Coolify fallback: download data.zip and stream via `unzip -p`.
 */

import { Database } from "bun:sqlite";
import { createReadStream, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fetchOriginalToDisk } from "../src/lib/fetch-original";
import { imageKeyFromUrl } from "../src/lib/image-key";
import { isImageCacheComplete, isValidImageKey, warmImageCacheFromDisk } from "../src/lib/image-transform";
import { ensureDataDirs } from "../src/lib/paths";
import { extractZipMemberToFile } from "../src/lib/zip-fs";

const ROOT = resolve(import.meta.dir, "..");
const DATABASE_PATH = process.env.DATABASE_PATH ?? join(ROOT, "data/starmaster.db");

function dirnameSafe(p: string) {
  return p.includes("/") ? p.slice(0, p.lastIndexOf("/")) || "." : ".";
}

// Prefer the DB volume (e.g. /data in Docker) so zip/SQL survive restarts and
// don't fill the ephemeral container filesystem.
const DATA_DIR = process.env.DATA_DIR ?? dirnameSafe(DATABASE_PATH) ?? join(ROOT, "data");
const ORIGINALS_DIR = process.env.ORIGINALS_DIR ?? join(DATA_DIR, "originals");
const PRODUCT_LIMIT = process.env.SEED_PRODUCT_LIMIT
  ? Number(process.env.SEED_PRODUCT_LIMIT)
  : Infinity;
const LOCAL_SQL = process.env.SEED_SQL_PATH ?? resolve(ROOT, "../NextFaster/data/data.sql");
const DATA_ZIP_URL =
  process.env.SEED_ZIP_URL ??
  "https://media.githubusercontent.com/media/ethanniser/NextFaster/main/data/data.zip";
const DATA_ZIP_PATH = process.env.SEED_ZIP_PATH ?? join(DATA_DIR, "data.zip");
const EXTRACTED_SQL_PATH = join(DATA_DIR, "_extracted_data.sql");

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(dirnameSafe(DATABASE_PATH), { recursive: true });
mkdirSync(ORIGINALS_DIR, { recursive: true });

function log(msg: string) {
  console.log(`[seed] ${msg}`);
}

async function openSqlLines(): Promise<AsyncIterable<string>> {
  if (existsSync(LOCAL_SQL)) {
    log(`reading local SQL: ${LOCAL_SQL}`);
    return createInterface({
      input: createReadStream(LOCAL_SQL, { encoding: "utf8" }),
      crlfDelay: Infinity,
    });
  }

  if (!existsSync(DATA_ZIP_PATH)) {
    log(`downloading dataset zip → ${DATA_ZIP_PATH}`);
    const res = await fetch(DATA_ZIP_URL);
    if (!res.ok) throw new Error(`Failed to download data.zip: ${res.status}`);
    await Bun.write(DATA_ZIP_PATH, res);
  }

  log(`extracting data.sql from zip: ${DATA_ZIP_PATH}`);
  await extractZipMemberToFile(DATA_ZIP_PATH, "data.sql", EXTRACTED_SQL_PATH);
  return createInterface({
    input: createReadStream(EXTRACTED_SQL_PATH, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });
}

function unescapePg(value: string): string | null {
  if (value === "\\N") return null;
  return value
    .replace(/\\t/g, "\t")
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\\\/g, "\\");
}

function upsertImageSource(key: string, url: string): void {
  db.query(
    `INSERT INTO image_sources(key, url) VALUES(?, ?)
     ON CONFLICT(key) DO UPDATE SET url = excluded.url`,
  ).run(key, url);
}

function imageSourceCount(): number {
  return db.query<{ c: number }, []>("SELECT COUNT(*) AS c FROM image_sources").get()?.c ?? 0;
}

function missingOriginalKeys(): string[] {
  const rows = db
    .query<{ image_url: string }, []>(
      `
      SELECT DISTINCT image_url FROM (
        SELECT image_url FROM categories WHERE image_url IS NOT NULL AND image_url != ''
        UNION
        SELECT image_url FROM subcategories WHERE image_url IS NOT NULL AND image_url != ''
        UNION
        SELECT image_url FROM products WHERE image_url IS NOT NULL AND image_url != ''
      )
      `,
    )
    .all();
  return rows
    .map((r) => r.image_url)
    .filter((url): url is string => isValidImageKey(url))
    .filter((key) => {
      const dest = join(ORIGINALS_DIR, key);
      try {
        return !existsSync(dest) || Bun.file(dest).size === 0;
      } catch {
        return true;
      }
    });
}

async function mapPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
) {
  let i = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      const item = items[idx];
      if (item !== undefined) await worker(item, idx);
    }
  });
  await Promise.all(runners);
}

const db = new Database(DATABASE_PATH, { create: true });
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = OFF;
  PRAGMA temp_store = MEMORY;
  PRAGMA foreign_keys = OFF;
`);

// Ensure schema exists (same as migrate, without FKs during load).
db.exec(`
  CREATE TABLE IF NOT EXISTS collections (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE
  );
  CREATE TABLE IF NOT EXISTS categories (
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    collection_id INTEGER NOT NULL,
    image_url TEXT,
    product_count INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS subcollections (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    category_slug TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS subcategories (
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    subcollection_id INTEGER NOT NULL,
    image_url TEXT,
    product_count INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS products (
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    price REAL NOT NULL,
    subcategory_slug TEXT NOT NULL,
    category_slug TEXT,
    image_url TEXT
  );
  CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS image_sources (
    key TEXT PRIMARY KEY,
    url TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS image_sources_url_idx ON image_sources(url);
`);

type TableName = "collections" | "categories" | "subcollections" | "subcategories" | "products";

const COPY_RE = /^COPY public\.(collections|categories|subcollections|subcategories|products) /;

const insertSql: Record<TableName, string> = {
  collections: `INSERT OR REPLACE INTO collections(id, name, slug) VALUES (?, ?, ?)`,
  categories: `INSERT OR REPLACE INTO categories(slug, name, collection_id, image_url, product_count) VALUES (?, ?, ?, ?, 0)`,
  subcollections: `INSERT OR REPLACE INTO subcollections(id, name, category_slug) VALUES (?, ?, ?)`,
  subcategories: `INSERT OR REPLACE INTO subcategories(slug, name, subcollection_id, image_url, product_count) VALUES (?, ?, ?, ?, 0)`,
  products: `INSERT OR REPLACE INTO products(slug, name, description, price, subcategory_slug, category_slug, image_url) VALUES (?, ?, ?, ?, ?, NULL, ?)`,
};

function tableCount(table: TableName): number {
  return db.query<{ c: number }, []>(`SELECT COUNT(*) AS c FROM ${table}`).get()?.c ?? 0;
}

function getMeta(key: string): string | null {
  const row = db
    .query<{ value: string }, [string]>("SELECT value FROM meta WHERE key = ?")
    .get(key);
  return row?.value ?? null;
}

function setMeta(key: string, value: string): void {
  db.query(
    `INSERT INTO meta(key, value) VALUES(?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, value);
}

function ftsProductCount(): number | null {
  try {
    return db.query<{ c: number }, []>("SELECT COUNT(*) AS c FROM products_fts").get()?.c ?? null;
  } catch {
    return null;
  }
}

function catalogIndexingComplete(): boolean {
  if (!getMeta("seeded_at")) return false;
  const metaCount = getMeta("product_count");
  const productCount = tableCount("products");
  if (!metaCount || Number(metaCount) !== productCount) return false;
  const ftsCount = ftsProductCount();
  return ftsCount !== null && ftsCount === productCount;
}

function hasRemoteImageUrls(): boolean {
  const row = db
    .query<{ n: number }, []>(
      `
      SELECT 1 AS n FROM (
        SELECT image_url FROM categories WHERE image_url LIKE 'http%'
        UNION
        SELECT image_url FROM subcategories WHERE image_url LIKE 'http%'
        UNION
        SELECT image_url FROM products WHERE image_url LIKE 'http%'
      ) LIMIT 1
      `,
    )
    .get();
  return row != null;
}

async function importSql(): Promise<boolean> {
  if (process.env.FORCE_RESEED === "1") {
    log("FORCE_RESEED=1 — clearing catalog tables");
    db.exec(`
      DELETE FROM products;
      DELETE FROM subcategories;
      DELETE FROM subcollections;
      DELETE FROM categories;
      DELETE FROM collections;
    `);
  }

  const catalogTables: TableName[] = [
    "collections",
    "categories",
    "subcollections",
    "subcategories",
    "products",
  ];
  const pending = new Set(catalogTables.filter((table) => tableCount(table) === 0));
  if (pending.size === 0) {
    log("catalog tables already populated; skip SQL import (FORCE_RESEED=1 to override)");
    return false;
  }
  log(
    `importing empty tables: ${[...pending].join(", ")} (existing rows are kept; FORCE_RESEED=1 clears them)`,
  );

  const counts: Record<TableName, number> = {
    collections: 0,
    categories: 0,
    subcollections: 0,
    subcategories: 0,
    products: 0,
  };
  // When limited, prefer covering many subcategories instead of dumping the
  // first N product rows (which leaves most subcategory pages empty).
  // NextFaster's dump emits products BEFORE subcategories, so limited seeds
  // import taxonomy first, then sample products in a second pass.
  const productsPerSub = new Map<string, number>();
  let maxPerSubcategory = Infinity;
  let limitedStopLogged = false;

  const flush = db.transaction((table: TableName, rows: unknown[][]) => {
    const stmt = db.prepare(insertSql[table]);
    for (const row of rows) stmt.run(...(row as never[]));
  });

  async function streamTables(include: ReadonlySet<TableName>) {
    const lines = await openSqlLines();
    let current: TableName | null = null;
    let batch: unknown[][] = [];
    let skipping = false;

    const pushRow = (table: TableName, row: unknown[]) => {
      batch.push(row);
      counts[table]++;
      if (batch.length >= 10_000) {
        flush(table, batch);
        batch = [];
        if (table === "products" && counts.products % 100_000 === 0) {
          log(`products imported: ${counts.products.toLocaleString()}`);
        }
      }
    };

    for await (const line of lines) {
      if (!current) {
        const m = line.match(COPY_RE);
        if (m) {
          current = m[1] as TableName;
          batch = [];
          skipping = !include.has(current);
          if (!skipping) log(`copy start: ${current}`);
        }
        continue;
      }

      if (line === "\\.") {
        if (!skipping) {
          if (batch.length) flush(current, batch);
          batch = [];
          log(`copy done: ${current} (${counts[current].toLocaleString()} rows)`);
        }
        current = null;
        skipping = false;
        continue;
      }

      if (skipping) continue;

      const cols = line.split("\t").map(unescapePg);

      switch (current) {
        case "collections": {
          pushRow(current, [Number(cols[0]), cols[1], cols[2]]);
          break;
        }
        case "categories": {
          pushRow(current, [cols[0], cols[1], Number(cols[2]), cols[3]]);
          break;
        }
        case "subcollections": {
          pushRow(current, [Number(cols[0]), cols[1], cols[2]]);
          break;
        }
        case "subcategories": {
          pushRow(current, [cols[0], cols[1], Number(cols[2]), cols[3]]);
          break;
        }
        case "products": {
          if (counts.products >= PRODUCT_LIMIT) {
            if (!limitedStopLogged) {
              if (batch.length) {
                flush(current, batch);
                batch = [];
              }
              log(`hit SEED_PRODUCT_LIMIT=${PRODUCT_LIMIT}; skipping remaining products`);
              limitedStopLogged = true;
            }
            break;
          }
          const subcategorySlug = cols[4];
          if (!subcategorySlug) break;
          const taken = productsPerSub.get(subcategorySlug) ?? 0;
          if (taken >= maxPerSubcategory) break;
          pushRow(current, [cols[0], cols[1], cols[2], Number(cols[3]), subcategorySlug, cols[5]]);
          productsPerSub.set(subcategorySlug, taken + 1);
          break;
        }
      }
    }
  }

  const taxonomy: ReadonlySet<TableName> = new Set([
    "collections",
    "categories",
    "subcollections",
    "subcategories",
  ]);

  // Taxonomy is small and comes after the million product rows in the dump.
  // Load it first so category pages work even if the product copy is interrupted.
  const taxonomyPending = new Set([...taxonomy].filter((table) => pending.has(table)));
  if (taxonomyPending.size > 0) await streamTables(taxonomyPending);

  if (pending.has("products")) {
    if (Number.isFinite(PRODUCT_LIMIT)) {
      const subcategoryCount = Math.max(counts.subcategories, tableCount("subcategories"));
      maxPerSubcategory = Math.max(1, Math.ceil(PRODUCT_LIMIT / Math.max(1, subcategoryCount)));
      log(
        `SEED_PRODUCT_LIMIT=${PRODUCT_LIMIT}; sampling ≤${maxPerSubcategory} product(s) per subcategory across ${subcategoryCount.toLocaleString()} subcategories`,
      );
    }
    await streamTables(new Set<TableName>(["products"]));
  }

  log(
    `import complete — collections=${counts.collections}, categories=${counts.categories}, subcollections=${counts.subcollections}, subcategories=${counts.subcategories}, products=${counts.products}`,
  );
  return true;
}

async function ingestImageSourcesFromSql(): Promise<number> {
  const upsert = db.prepare(
    `INSERT INTO image_sources(key, url) VALUES(?, ?)
     ON CONFLICT(key) DO UPDATE SET url = excluded.url`,
  );
  let count = 0;
  const lines = await openSqlLines();
  let current: TableName | null = null;

  for await (const line of lines) {
    if (!current) {
      const m = line.match(COPY_RE);
      if (m) current = m[1] as TableName;
      continue;
    }
    if (line === "\\.") {
      current = null;
      continue;
    }
    if (
      current !== "categories" &&
      current !== "subcategories" &&
      current !== "products"
    ) {
      continue;
    }

    const cols = line.split("\t").map(unescapePg);
    let imageUrl: string | null = null;
    if (current === "products") imageUrl = cols[5] ?? null;
    else imageUrl = cols[3] ?? null;

    if (!imageUrl?.startsWith("http")) continue;
    const key = imageKeyFromUrl(imageUrl);
    upsert.run(key, imageUrl);
    count++;
  }

  log(`image_sources ingested from SQL: ${count.toLocaleString()} url(s)`);
  return count;
}

async function mirrorUrlsToDisk(urls: string[], urlToKey: Map<string, string>) {
  let downloaded = 0;
  let skipped = 0;
  let failed = 0;

  await mapPool(urls, 16, async (url) => {
    const key = urlToKey.get(url)!;
    const dest = join(ORIGINALS_DIR, key);
    if (existsSync(dest) && Bun.file(dest).size > 0) {
      skipped++;
      return;
    }

    try {
      await fetchOriginalToDisk(key, url);
      downloaded++;
      if ((downloaded + skipped) % 100 === 0) {
        log(`images progress: ${downloaded + skipped}/${urls.length}`);
      }
    } catch (err) {
      failed++;
      if (failed <= 5) {
        log(`image download failed: ${url} (${String(err)})`);
      }
    }
  });

  log(`images done — downloaded=${downloaded}, skipped=${skipped}, failed=${failed}`);
  return { downloaded, skipped, failed };
}

async function mirrorMissingFromSources(): Promise<void> {
  const missing = missingOriginalKeys();
  if (missing.length === 0) {
    log("all catalog originals present on disk");
    return;
  }

  log(`${missing.length.toLocaleString()} local image key(s) missing files on disk`);
  if (imageSourceCount() === 0) {
    await ingestImageSourcesFromSql();
  }

  const placeholders = missing.map(() => "?").join(",");
  const sources = db
    .query<{ key: string; url: string }, string[]>(
      `SELECT key, url FROM image_sources WHERE key IN (${placeholders})`,
    )
    .all(...missing);

  if (sources.length === 0) {
    log("no image_sources rows for missing keys — cannot repair originals");
    return;
  }

  const urlToKey = new Map<string, string>();
  for (const row of sources) urlToKey.set(row.url, row.key);

  const urls = [...urlToKey.keys()];
  log(`repairing ${urls.length.toLocaleString()} original(s) from image_sources`);
  await mirrorUrlsToDisk(urls, urlToKey);

  if (missingOriginalKeys().length === 0) {
    setMeta("images_mirrored_at", new Date().toISOString());
  }
}

async function mirrorImages() {
  if (!hasRemoteImageUrls()) {
    await mirrorMissingFromSources();
    return;
  }

  const urls = db
    .query<{ image_url: string }, []>(
      `
      SELECT DISTINCT image_url FROM (
        SELECT image_url FROM categories WHERE image_url IS NOT NULL AND image_url != ''
        UNION
        SELECT image_url FROM subcategories WHERE image_url IS NOT NULL AND image_url != ''
        UNION
        SELECT image_url FROM products WHERE image_url IS NOT NULL AND image_url != ''
      )
      `,
    )
    .all()
    .map((r) => r.image_url)
    .filter((u) => u.startsWith("http"));

  log(`unique remote image urls: ${urls.length}`);

  const urlToKey = new Map<string, string>();
  for (const url of urls) {
    const key = imageKeyFromUrl(url);
    urlToKey.set(url, key);
    upsertImageSource(key, url);
  }

  const { failed } = await mirrorUrlsToDisk(urls, urlToKey);

  // Keep the remote URL when the file never landed, so pages can still hotlink it.
  const rewrite = db.transaction(() => {
    for (const [url, key] of urlToKey) {
      const dest = join(ORIGINALS_DIR, key);
      if (!existsSync(dest) || Bun.file(dest).size === 0) continue;
      db.query(`UPDATE categories SET image_url = ? WHERE image_url = ?`).run(key, url);
      db.query(`UPDATE subcategories SET image_url = ? WHERE image_url = ?`).run(key, url);
      db.query(`UPDATE products SET image_url = ? WHERE image_url = ?`).run(key, url);
    }
  });
  rewrite();
  log("rewrote image_url columns to local keys for files on disk");
  if (failed === 0 && !hasRemoteImageUrls()) {
    setMeta("images_mirrored_at", new Date().toISOString());
  }
}

function backfillAndIndex() {
  log("backfilling products.category_slug");
  db.exec(`
    UPDATE products
    SET category_slug = (
      SELECT sc.category_slug
      FROM subcategories s
      JOIN subcollections sc ON sc.id = s.subcollection_id
      WHERE s.slug = products.subcategory_slug
    )
    WHERE category_slug IS NULL OR category_slug = '';
  `);

  log("computing subcategory product counts");
  db.exec(`
    UPDATE subcategories
    SET product_count = (
      SELECT COUNT(*) FROM products p WHERE p.subcategory_slug = subcategories.slug
    );
  `);

  // Limited seeds can't cover every subcategory; drop empty taxonomy so the
  // UI never links to product-less subcategory pages.
  if (Number.isFinite(PRODUCT_LIMIT)) {
    log("pruning empty subcategories/subcollections/categories (limited seed)");
    db.exec(`
      DELETE FROM subcategories WHERE product_count = 0;
      DELETE FROM subcollections
      WHERE id NOT IN (SELECT DISTINCT subcollection_id FROM subcategories);
      DELETE FROM categories
      WHERE slug NOT IN (SELECT DISTINCT category_slug FROM subcollections);
      DELETE FROM collections
      WHERE id NOT IN (SELECT DISTINCT collection_id FROM categories);
    `);
  }

  log("computing category product counts");
  db.exec(`
    UPDATE categories
    SET product_count = (
      SELECT COUNT(*)
      FROM products p
      WHERE p.category_slug = categories.slug
    );
  `);

  log("creating indexes");
  db.exec(`
    CREATE INDEX IF NOT EXISTS categories_collection_id_idx ON categories(collection_id);
    CREATE INDEX IF NOT EXISTS subcollections_category_slug_idx ON subcollections(category_slug);
    CREATE INDEX IF NOT EXISTS subcategories_subcollection_id_idx ON subcategories(subcollection_id);
    CREATE INDEX IF NOT EXISTS products_subcategory_slug_idx ON products(subcategory_slug);
    CREATE INDEX IF NOT EXISTS products_category_slug_idx ON products(category_slug);
    CREATE INDEX IF NOT EXISTS products_name_prefix_idx ON products(name COLLATE NOCASE);
  `);

  log("building FTS5 index (this can take a few minutes on full dataset)");
  db.exec(`DROP TABLE IF EXISTS products_fts`);
  db.exec(`
    CREATE VIRTUAL TABLE products_fts USING fts5(
      name,
      content='products',
      content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2'
    );
  `);
  db.exec(`INSERT INTO products_fts(rowid, name) SELECT rowid, name FROM products`);

  db.exec(`ANALYZE;`);
  db.exec(`PRAGMA optimize;`);
  db.exec(`PRAGMA foreign_keys = ON;`);
  db.exec(`PRAGMA synchronous = NORMAL;`);

  const productCount =
    db.query<{ c: number }, []>(`SELECT COUNT(*) AS c FROM products`).get()?.c ?? 0;

  const now = new Date().toISOString();
  setMeta("seeded_at", now);
  setMeta("product_count", String(productCount));

  log(`ready — ${productCount.toLocaleString()} products indexed`);
}

function countOriginalsOnDisk(): number {
  try {
    return readdirSync(ORIGINALS_DIR).filter((n) => isValidImageKey(n)).length;
  } catch {
    return 0;
  }
}

function dbReferencesLocalImageKeys(): boolean {
  try {
    const row = db
    .query<{ c: number }, []>(
      `
      SELECT COUNT(*) AS c FROM (
        SELECT image_url FROM categories
        UNION ALL SELECT image_url FROM subcategories
        UNION ALL SELECT image_url FROM products
      )
      WHERE image_url GLOB '[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f].jpg'
      `,
    )
    .get();
    return (row?.c ?? 0) > 0;
  } catch {
    return false;
  }
}

async function main() {
  const started = Date.now();
  log(`database: ${DATABASE_PATH}`);
  ensureDataDirs();
  const originals = countOriginalsOnDisk();
  if (originals === 0) {
    log(
      "no originals on disk — run seed with SEED_MIRROR_IMAGES=true to mirror blobs, or copy into ORIGINALS_DIR",
    );
  } else {
    log(`originals on disk: ${originals.toLocaleString()}`);
  }
  if (originals === 0 && dbReferencesLocalImageKeys()) {
    log(
      "database already uses local image keys but originals are missing; re-run mirror or re-import with remote URLs",
    );
  }
  const didImport = await importSql();
  const forceIndex = process.env.FORCE_RESEED === "1" || process.env.FORCE_SEED_INDEX === "1";
  // Index before the optional image download so a mirror failure cannot
  // leave the catalog unmarked and trigger another full import.
  if (didImport || forceIndex || !catalogIndexingComplete()) {
    if (!didImport && !forceIndex) {
      log("catalog indexing incomplete; running backfill/FTS");
    }
    backfillAndIndex();
  } else {
    log("catalog already indexed; skip backfill/FTS (FORCE_SEED_INDEX=1 to rebuild)");
  }

  if (process.env.SEED_MIRROR_IMAGES === "false") {
    log("skipping image mirror; pages use the dataset image URLs");
  } else {
    await mirrorImages();
  }

  if (process.env.WARM_IMAGE_CACHE === "false") {
    log("skipping image cache warm");
  } else if (process.env.FORCE_IMAGE_WARM !== "1" && isImageCacheComplete()) {
    log("image cache complete; skip warm (FORCE_IMAGE_WARM=1 to rebuild)");
    if (!getMeta("image_cache_warmed_at")) {
      setMeta("image_cache_warmed_at", new Date().toISOString());
    }
  } else {
    log("warming image cache (WebP variants)");
    const warm = await warmImageCacheFromDisk(log);
    if (warm.failed === 0 && (warm.generated > 0 || isImageCacheComplete())) {
      setMeta("image_cache_warmed_at", new Date().toISOString());
    }
  }
  log(`finished in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
