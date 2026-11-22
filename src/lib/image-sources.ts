import { existsSync } from "node:fs";
import { join } from "node:path";
import { db } from "../db/client";
import { imageKeyFromUrl } from "./image-key";
import { isValidImageKey } from "./image-transform";
import { ORIGINALS_DIR } from "./paths";

export function ensureImageSourcesTable(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS image_sources (
      key TEXT PRIMARY KEY,
      url TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS image_sources_url_idx ON image_sources(url);
  `);
}

export function upsertImageSource(key: string, url: string): void {
  ensureImageSourcesTable();
  db.query(
    `INSERT INTO image_sources(key, url) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET url = excluded.url`,
  ).run(key, url);
}

export function getImageSourceUrl(key: string): string | null {
  ensureImageSourcesTable();
  const row = db
    .query<{ url: string }, [string]>("SELECT url FROM image_sources WHERE key = ?")
    .get(key);
  return row?.url ?? null;
}

export function imageSourceCount(): number {
  ensureImageSourcesTable();
  return db.query<{ c: number }, []>("SELECT COUNT(*) AS c FROM image_sources").get()?.c ?? 0;
}

export function distinctLocalImageKeysInCatalog(): string[] {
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
  return rows.map((r) => r.image_url).filter((url) => isValidImageKey(url));
}

export function missingOriginalKeys(): string[] {
  const keys = distinctLocalImageKeysInCatalog();
  return keys.filter((key) => {
    const dest = join(ORIGINALS_DIR, key);
    try {
      if (!existsSync(dest)) return true;
      return Bun.file(dest).size === 0;
    } catch {
      return true;
    }
  });
}

export function rememberImageSourceFromUrl(url: string): void {
  if (!url.startsWith("http")) return;
  upsertImageSource(imageKeyFromUrl(url), url);
}
