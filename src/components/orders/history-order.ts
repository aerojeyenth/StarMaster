import { html } from "hono/html";
import type { OrderHistoryRow } from "../../db/types";
import { imgSrc } from "../../lib/images";

export type OrderHistoryGroup = {
  orderId: number;
  poNumber: string;
  createdAt: string;
  items: OrderHistoryRow[];
  totalCents: number;
};

export function groupOrderHistory(rows: OrderHistoryRow[]): OrderHistoryGroup[] {
  const groups: OrderHistoryGroup[] = [];
  let current: OrderHistoryGroup | null = null;

  for (const row of rows) {
    if (!current || current.orderId !== row.order_id) {
      current = {
        orderId: row.order_id,
        poNumber: row.po_number,
        createdAt: row.created_at,
        items: [],
        totalCents: 0,
      };
      groups.push(current);
    }
    current.items.push(row);
    current.totalCents += row.unit_price_cents * row.quantity;
  }

  return groups;
}

function formatOrderDateTime(createdAt: string): { label: string; datetime: string } {
  const parsed = new Date(createdAt.includes("T") ? createdAt : createdAt.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) {
    return { label: createdAt, datetime: createdAt };
  }
  return {
    label: parsed.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
    datetime: parsed.toISOString(),
  };
}

function HistoryOrderLine(row: OrderHistoryRow) {
  const total = ((row.unit_price_cents * row.quantity) / 100).toFixed(2);
  const unit = (row.unit_price_cents / 100).toFixed(2);
  const href = `/products/${row.category_slug}/${row.subcategory_slug}/${row.product_slug}`;

  return html`
    <article class="history-order-line">
      <a href="${href}" class="history-order-product">
        <img
          src="${imgSrc(row.image_url, { width: 96, quality: 80 })}"
          alt=""
          width="72"
          height="72"
          loading="lazy"
          decoding="async"
        />
        <div class="history-order-copy">
          <h3 class="history-order-name">${row.product_name}</h3>
        </div>
      </a>
      <dl class="history-order-meta history-order-meta--line">
        <div class="history-order-meta-item">
          <dt>Qty</dt>
          <dd>${row.quantity}</dd>
        </div>
        <div class="history-order-meta-item">
          <dt>Line total</dt>
          <dd>
            <span class="strong">$${total}</span>
            <span class="muted history-order-unit">@ $${unit}</span>
          </dd>
        </div>
      </dl>
    </article>
  `;
}

export function HistoryOrderGroup(group: OrderHistoryGroup) {
  const { label, datetime } = formatOrderDateTime(group.createdAt);
  const orderTotal = (group.totalCents / 100).toFixed(2);
  const itemCount = group.items.length;

  return html`
    <details class="history-order-disclosure">
      <summary class="history-order-disclosure-summary">
        <span class="history-order-disclosure-chevron icon-end" aria-hidden="true"></span>
        <span class="history-order-disclosure-copy">
          <span class="history-order-group-title">
            <time datetime="${datetime}">${label}</time>
          </span>
          <span class="history-order-group-details muted">
            Order #${group.orderId}
            <span class="history-order-group-sep" aria-hidden="true">·</span>
            PO <span class="strong">${group.poNumber}</span>
            <span class="history-order-group-sep" aria-hidden="true">·</span>
            ${itemCount} ${itemCount === 1 ? "item" : "items"}
            <span class="history-order-group-sep" aria-hidden="true">·</span>
            <span class="strong">$${orderTotal}</span>
          </span>
        </span>
      </summary>
      <div class="history-group-lines">
        ${group.items.map((row) => HistoryOrderLine(row))}
      </div>
    </details>
  `;
}
