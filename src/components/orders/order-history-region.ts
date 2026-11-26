import { html } from "hono/html";
import { compactElementPatchHtml, type LivePatch } from "../../lib/datastar";
import type { OrderHistoryView } from "../../lib/order-history-paging";
import { groupOrderHistory, HistoryOrderGroup } from "./history-order";
import { OrderHistoryPagination } from "./order-history-pagination";

export type { OrderHistoryView };

export function OrderHistoryLede(totalOrders: number) {
  return html`
    <p id="order-history-lede" class="page-lede muted">
      ${
        totalOrders === 0
          ? "Your placed orders will show up here."
          : `${totalOrders.toLocaleString()} previous ${totalOrders === 1 ? "order" : "orders"}`
      }
    </p>
  `;
}

function OrderHistoryEmpty() {
  return html`
    <div class="empty-cart" role="status">
      <p class="accent">No orders yet</p>
      <p class="muted">When you place an order from the cart, it will appear here.</p>
      <p class="history-empty-cta">
        <a href="/order" class="btn-outline" data-no-prefetch>Go to cart</a>
      </p>
    </div>
  `;
}

export function OrderHistoryPaginatedRegion(view: OrderHistoryView) {
  if (view.totalOrders === 0) {
    return html`
      <div id="order-history-region">${OrderHistoryEmpty()}</div>
    `;
  }

  const groups = groupOrderHistory(view.rows);
  return html`
    <div id="order-history-region">
      <section class="history-orders" aria-label="Order history">
        <div class="history-list">
          ${groups.map((group) => HistoryOrderGroup(group))}
        </div>
      </section>
      ${OrderHistoryPagination(view.totalOrders, view.offset, view.pageSize)}
    </div>
  `;
}

function stringify(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(stringify).join("");
  if (node == null || typeof node === "boolean") return "";
  return String(node);
}

/** Fragment HTML for one-shot Datastar SSE (`sseElementPatches`). */
export function orderHistorySseFragments(view: OrderHistoryView): string[] {
  return [
    compactElementPatchHtml(stringify(OrderHistoryLede(view.totalOrders))),
    compactElementPatchHtml(stringify(OrderHistoryPaginatedRegion(view))),
  ];
}

/** Order history SSE patches (lede + paginated region). */
export function OrderHistoryRegionString(view: OrderHistoryView): string {
  return orderHistorySseFragments(view).join("");
}

export function liveOrderHistoryPatch(view: OrderHistoryView): LivePatch {
  return {
    topic: "orders.history",
    html: OrderHistoryRegionString(view),
  };
}
