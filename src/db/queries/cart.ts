import { db, dbRead } from "../client";
import type { CartLine, User } from "../types";
import { createGuestUser, findUserByTabId, touchGuestUser } from "./users";

const qCartLinesForUser = db.query<{ product_slug: string; quantity: number }, [number]>(
  `SELECT product_slug, quantity FROM cart_items WHERE user_id = ?`,
);

const qCartCount = dbRead.query<{ total: number }, [number]>(
  `SELECT COALESCE(SUM(quantity), 0) AS total FROM cart_items WHERE user_id = ?`,
);

const CART_DETAILED_SQL = `SELECT p.slug, p.name, p.description, p.price, p.subcategory_slug, p.category_slug,
          p.image_url, c.quantity
   FROM cart_items c
   JOIN products p ON p.slug = c.product_slug
   WHERE c.user_id = ?
   ORDER BY c.updated_at DESC`;

const qCartDetailed = dbRead.query<CartLine, [number]>(CART_DETAILED_SQL);

/** Writer connection so checkout sees items committed on `db`, not a readonly snapshot. */
const qCartDetailedForCheckout = db.query<CartLine, [number]>(CART_DETAILED_SQL);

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

export function getCartCount(userId: number): number {
  return qCartCount.get(userId)?.total ?? 0;
}

export function getDetailedCart(userId: number): CartLine[] {
  return qCartDetailed.all(userId);
}

export function getDetailedCartForCheckout(userId: number): CartLine[] {
  return qCartDetailedForCheckout.all(userId);
}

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

/** Guest cart add: create/find guest + upsert in one commit; skip touch when guest is new. */
export function addToCartForTab(tabId: string, productSlug: string, qty = 1): User {
  const tx = db.transaction(() => {
    let created = false;
    let user = findUserByTabId(tabId);
    if (!user) {
      try {
        user = createGuestUser(tabId);
        created = true;
      } catch {
        const raced = findUserByTabId(tabId);
        if (!raced) throw new Error("Failed to create guest user");
        user = raced;
      }
    }
    if (!created) touchGuestUser(user.id);
    qUpsertCartItem.run(user.id, productSlug, qty, Date.now());
    return user;
  });
  return tx();
}

export function removeFromCart(userId: number, productSlug: string) {
  qRemoveCartItem.run(userId, productSlug);
}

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
