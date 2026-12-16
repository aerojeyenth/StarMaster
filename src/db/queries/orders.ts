import { sqliteCreatedAtToIso } from "../../lib/datetime";
import { db } from "../client";
import type { OrderHistoryRow } from "../types";
import { clearCart, getDetailedCartForCheckout } from "./cart";

/** Second tap / Datastar retry after a checkout that already cleared the cart. */
export const CHECKOUT_RETRY_MS = 15_000;

const qLatestOrderCreatedAt = db.query<{ created_at: string }, [number]>(
  `SELECT created_at FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 1`,
);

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

export function wasOrderPlacedRecently(userId: number, withinMs = CHECKOUT_RETRY_MS): boolean {
  const row = qLatestOrderCreatedAt.get(userId);
  if (!row?.created_at) return false;
  const at = Date.parse(sqliteCreatedAtToIso(row.created_at));
  return Number.isFinite(at) && Date.now() - at <= withinMs;
}

export function placeOrder(userId: number): {
  poNumber: string;
  orderId: number;
} {
  const date = new Date();
  const ymd = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const poNumber = `PO-${ymd}-${suffix}`;

  const tx = db.transaction(() => {
    const cart = getDetailedCartForCheckout(userId);
    if (cart.length === 0) {
      throw new Error("Cart is empty");
    }

    const totalCents = cart.reduce(
      (sum, item) => sum + Math.round(item.price * 100) * item.quantity,
      0,
    );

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

    clearCart(userId);
    return order.id;
  });

  const orderId = tx();
  return { poNumber, orderId };
}

export function countUserOrders(userId: number): number {
  return qCountUserOrders.get(userId)?.n ?? 0;
}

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
