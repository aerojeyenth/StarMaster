import { db, dbRead } from "../client";
import type { Product } from "../types";

export type WishlistColumnRow = {
  id: number;
  user_id: number;
  title: string;
  position: number;
  is_inbox: number;
  created_at: number;
};

export type WishlistItemRow = Product & {
  column_id: number;
  position: number;
  added_at: number;
};

export type WishlistBoard = {
  columns: WishlistColumnRow[];
  items: WishlistItemRow[];
};

const DEFAULT_COLUMN_TITLES = ["Christmas", "New Year", "Birthday", "Anniversary"] as const;

const qColumnsForUser = db.query<WishlistColumnRow, [number]>(
  `SELECT id, user_id, title, position, is_inbox, created_at
   FROM wishlist_columns WHERE user_id = ? ORDER BY position ASC`,
);

const qItemsForUser = db.query<WishlistItemRow, [number]>(
  `SELECT p.slug, p.name, p.description, p.price, p.subcategory_slug, p.category_slug, p.image_url,
          w.column_id, w.position, w.added_at
   FROM wishlist_items w
   JOIN products p ON p.slug = w.product_slug
   WHERE w.user_id = ?
   ORDER BY w.column_id, w.position ASC`,
);

const qInboxColumnId = db.query<{ id: number }, [number]>(
  `SELECT id FROM wishlist_columns WHERE user_id = ? AND is_inbox = 1 LIMIT 1`,
);

const qMaxItemPosition = db.query<{ max_pos: number | null }, [number, number]>(
  `SELECT MAX(position) AS max_pos FROM wishlist_items WHERE user_id = ? AND column_id = ?`,
);

const qInsertColumn = db.query(
  `INSERT INTO wishlist_columns(user_id, title, position, is_inbox, created_at)
   VALUES(?, ?, ?, 0, ?)`,
);

const qUpdateColumnTitle = db.query(
  `UPDATE wishlist_columns SET title = ? WHERE id = ? AND user_id = ? AND is_inbox = 0`,
);

const qDeleteColumn = db.query(
  `DELETE FROM wishlist_columns WHERE id = ? AND user_id = ? AND is_inbox = 0`,
);

const qMoveItemsToInbox = db.query(
  `UPDATE wishlist_items SET column_id = ? WHERE user_id = ? AND column_id = ?`,
);

const qUpsertWishlistItem = db.query(
  `INSERT INTO wishlist_items(user_id, product_slug, column_id, position, added_at)
   VALUES(?, ?, ?, ?, ?)
   ON CONFLICT(user_id, product_slug) DO UPDATE SET
     column_id = excluded.column_id,
     position = excluded.position,
     added_at = excluded.added_at`,
);

const qRemoveWishlistItem = db.query(
  `DELETE FROM wishlist_items WHERE user_id = ? AND product_slug = ?`,
);

const qMoveWishlistItem = db.query(
  `UPDATE wishlist_items SET column_id = ?, position = ? WHERE user_id = ? AND product_slug = ?`,
);

const qColumnOwnedByUser = db.query<{ id: number; is_inbox: number }, [number, number]>(
  `SELECT id, is_inbox FROM wishlist_columns WHERE id = ? AND user_id = ?`,
);

const qMaxColumnPosition = db.query<{ max_pos: number | null }, [number]>(
  `SELECT MAX(position) AS max_pos FROM wishlist_columns WHERE user_id = ?`,
);

const qProductOnWishlist = dbRead.query<{ one: number }, [number, string]>(
  `SELECT 1 AS one FROM wishlist_items WHERE user_id = ? AND product_slug = ? LIMIT 1`,
);

export function isProductOnWishlist(userId: number, productSlug: string): boolean {
  return qProductOnWishlist.get(userId, productSlug) != null;
}

export function ensureWishlistBoard(userId: number): void {
  const existing = qColumnsForUser.all(userId);
  if (existing.length > 0) return;

  const now = Date.now();
  const tx = db.transaction(() => {
    db.query(
      `INSERT INTO wishlist_columns(user_id, title, position, is_inbox, created_at)
       VALUES(?, 'Wishlist', 0, 1, ?)`,
    ).run(userId, now);
    DEFAULT_COLUMN_TITLES.forEach((title, i) => {
      qInsertColumn.run(userId, title, i + 1, now);
    });
  });
  tx();
}

export function getWishlistBoard(userId: number): WishlistBoard {
  ensureWishlistBoard(userId);
  return {
    columns: qColumnsForUser.all(userId),
    items: qItemsForUser.all(userId),
  };
}

function inboxColumnId(userId: number): number {
  ensureWishlistBoard(userId);
  const row = qInboxColumnId.get(userId);
  if (!row) throw new Error("Wishlist inbox missing");
  return row.id;
}

export function addWishlistItem(userId: number, productSlug: string): boolean {
  ensureWishlistBoard(userId);
  const columnId = inboxColumnId(userId);
  const max = qMaxItemPosition.get(userId, columnId)?.max_pos ?? -1;
  const position = max + 1;
  const now = Date.now();
  const before = qItemsForUser.all(userId).some((i) => i.slug === productSlug);
  qUpsertWishlistItem.run(userId, productSlug, columnId, position, now);
  return !before;
}

export function moveWishlistItem(
  userId: number,
  productSlug: string,
  columnId: number,
  position: number,
): boolean {
  const col = qColumnOwnedByUser.get(columnId, userId);
  if (!col) return false;

  const items = qItemsForUser.all(userId);
  const moving = items.find((i) => i.slug === productSlug);
  if (!moving) return false;

  const fromColumnId = moving.column_id;
  const insertAt = Math.max(0, Math.floor(position));

  const tx = db.transaction(() => {
    const targetSlugs = items
      .filter((i) => i.column_id === columnId && i.slug !== productSlug)
      .sort((a, b) => a.position - b.position)
      .map((i) => i.slug);
    targetSlugs.splice(Math.min(insertAt, targetSlugs.length), 0, productSlug);
    targetSlugs.forEach((slug, idx) => {
      qMoveWishlistItem.run(columnId, idx, userId, slug);
    });

    if (fromColumnId !== columnId) {
      const sourceSlugs = items
        .filter((i) => i.column_id === fromColumnId && i.slug !== productSlug)
        .sort((a, b) => a.position - b.position)
        .map((i) => i.slug);
      sourceSlugs.forEach((slug, idx) => {
        qMoveWishlistItem.run(fromColumnId, idx, userId, slug);
      });
    }
  });
  tx();
  return true;
}

export function removeWishlistItem(userId: number, productSlug: string): boolean {
  const result = qRemoveWishlistItem.run(userId, productSlug);
  return result.changes > 0;
}

export function createWishlistColumn(userId: number, title: string): number | null {
  const trimmed = title.trim();
  if (!trimmed) return null;
  ensureWishlistBoard(userId);
  const max = qMaxColumnPosition.get(userId)?.max_pos ?? -1;
  const now = Date.now();
  const result = qInsertColumn.run(userId, trimmed.slice(0, 80), max + 1, now);
  return Number(result.lastInsertRowid);
}

export function renameWishlistColumn(userId: number, columnId: number, title: string): boolean {
  const trimmed = title.trim();
  if (!trimmed) return false;
  const result = qUpdateColumnTitle.run(trimmed.slice(0, 80), columnId, userId);
  return result.changes > 0;
}

export function deleteWishlistColumn(userId: number, columnId: number): boolean {
  const col = qColumnOwnedByUser.get(columnId, userId);
  if (!col || col.is_inbox === 1) return false;
  const inboxId = inboxColumnId(userId);
  const tx = db.transaction(() => {
    qMoveItemsToInbox.run(inboxId, userId, columnId);
    qDeleteColumn.run(columnId, userId);
  });
  tx();
  return true;
}
