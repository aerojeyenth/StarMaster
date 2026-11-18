import { html } from "hono/html";
import { imgSrc } from "../lib/images";
import { isRegisteredUser, type AuthUser } from "../lib/auth";
import type { OrderHistoryRow } from "../db/queries";

export function OrderHistoryPage(
  user: AuthUser | null,
  rows: OrderHistoryRow[],
) {
  if (!isRegisteredUser(user)) {
    return html`
      <div class="order-page">
        <div class="page-heading">
          <h1 id="main-heading" tabindex="-1">Order History</h1>
        </div>
        <p class="accent strong">Log in to view order history</p>
      </div>
    `;
  }

  return html`
    <div class="order-page">
      <div class="page-heading">
        <h1 id="main-heading" tabindex="-1">Order History</h1>
      </div>
      <div
        class="history-table-wrap"
        tabindex="0"
        role="region"
        aria-labelledby="history-table-caption"
      >
        <table class="history-table">
          <caption id="history-table-caption" class="visually-hidden">
            Previous orders
          </caption>
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">Last Order Date</th>
              <th scope="col">Purchase Order</th>
              <th scope="col">Qty / Total</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length === 0
              ? html`
                  <tr>
                    <td colspan="4" class="empty-history">
                      You have no previous orders.<br />
                      When you place an order, it will appear here.
                    </td>
                  </tr>
                `
              : rows.map((row) => {
                  const total = (
                    (row.unit_price_cents * row.quantity) /
                    100
                  ).toFixed(2);
                  const href = `/products/${row.category_slug}/${row.subcategory_slug}/${row.product_slug}`;
                  return html`
                    <tr>
                      <th scope="row">
                        <a class="history-product" href="${href}">
                          <img
                            src="${imgSrc(row.image_url, {
                              width: 48,
                              quality: 65,
                            })}"
                            alt=""
                            width="48"
                            height="48"
                            loading="lazy"
                            decoding="async"
                          />
                          <span>${row.product_name}</span>
                        </a>
                      </th>
                      <td data-label="Last Order Date">
                        <time datetime="${row.created_at}">${row.created_at}</time>
                      </td>
                      <td data-label="Purchase Order">${row.po_number}</td>
                      <td data-label="Qty / Total">${row.quantity} / $${total}</td>
                    </tr>
                  `;
                })}
          </tbody>
        </table>
      </div>
    </div>
  `;
}
