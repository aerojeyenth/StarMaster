import { html } from "hono/html";
import type { OrderHistoryRow } from "../../db/queries";
import type { LivePatch } from "../../lib/datastar";
import { groupOrderHistory, HistoryOrderGroup } from "./history-order";

export function OrderHistoryLede(rows: OrderHistoryRow[]) {
  const count = groupOrderHistory(rows).length;
  return html`
    <p id="order-history-lede" class="page-lede muted">
      ${
        count === 0
          ? "Your placed orders will show up here."
          : `${count.toLocaleString()} previous ${count === 1 ? "order" : "orders"}`
      }
    </p>
  `;
}

export function OrderHistoryBody(rows: OrderHistoryRow[]) {
  if (rows.length === 0) {
    return html`
      <div id="order-history-body" class="empty-cart" role="status">
        <p class="accent">No orders yet</p>
        <p class="muted">When you place an order from the cart, it will appear here.</p>
        <p class="history-empty-cta">
          <a href="/order" class="btn-outline" data-no-prefetch>Go to cart</a>
        </p>
      </div>
    `;
  }

  const groups = groupOrderHistory(rows);
  return html`
    <section id="order-history-body" class="history-orders" aria-label="Order history">
      <div class="history-list">
        ${groups.map((group) => HistoryOrderGroup(group))}
      </div>
    </section>
  `;
}

function stringify(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(stringify).join("");
  if (node == null || typeof node === "boolean") return "";
  return String(node);
}

/** Order history SSE patches (lede + list or empty state). */
export function OrderHistoryRegionString(rows: OrderHistoryRow[]): string {
  return [OrderHistoryLede(rows), OrderHistoryBody(rows)].map(stringify).join("");
}

export function liveOrderHistoryPatch(rows: OrderHistoryRow[]): LivePatch {
  return {
    topic: "orders.history",
    html: OrderHistoryRegionString(rows),
  };
}
