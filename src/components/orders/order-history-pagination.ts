import { html, raw } from "hono/html";
import type { OrderPageSize } from "../../lib/order-history-paging";

export function OrderHistoryPagination(
  totalOrders: number,
  offset: number,
  pageSize: OrderPageSize,
) {
  const totalPages = Math.max(1, Math.ceil(totalOrders / pageSize));
  const page = Math.floor(offset / pageSize) + 1;
  const prevOffset = Math.max(0, offset - pageSize);
  const nextOffset = offset + pageSize;
  const hasPrev = offset > 0;
  const hasNext = nextOffset < totalOrders;

  const prevClick = hasPrev
    ? raw(`data-on:click="$orders.offset = ${prevOffset}; @get('/api/orders/history')"`)
    : "";
  const nextClick = hasNext
    ? raw(`data-on:click="$orders.offset = ${nextOffset}; @get('/api/orders/history')"`)
    : "";

  return html`
    <nav class="history-pager" aria-label="Order history pagination">
      <div class="history-pager-bar">
        <button
          type="button"
          class="history-pager-nav history-pager-nav--prev icon-start"
          aria-label="Previous page"
          ${hasPrev ? "" : "disabled"}
          ${prevClick}
        >
          Prev
        </button>

        <div class="history-pager-center">
          <p class="history-pager-status muted">
            Page <span class="strong">${page}</span> of ${totalPages}
          </p>
          <label class="history-pager-size">
            <span class="history-pager-size-text muted">Per page</span>
            <select
              class="history-pager-select"
              name="ordersPageSize"
              data-on:change="$orders.pageSize = +evt.target.value; $orders.offset = 0; @get('/api/orders/history')"
              aria-label="Orders per page"
            >
              <option value="5" ${pageSize === 5 ? "selected" : ""}>5</option>
              <option value="10" ${pageSize === 10 ? "selected" : ""}>10</option>
              <option value="15" ${pageSize === 15 ? "selected" : ""}>15</option>
            </select>
          </label>
        </div>

        <button
          type="button"
          class="history-pager-nav history-pager-nav--next icon-end"
          aria-label="Next page"
          ${hasNext ? "" : "disabled"}
          ${nextClick}
        >
          Next
        </button>
      </div>
    </nav>
  `;
}