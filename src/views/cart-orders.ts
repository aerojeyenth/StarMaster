import { html } from "hono/html";
import { imgSrc } from "../lib/images";
import type { AuthUser } from "../lib/auth";
import type { CartLine, OrderHistoryRow, Product } from "../db/queries";

export function cartBadgeHtml(count: number): string {
  if (count <= 0) {
    return `<span id="cart-badge" class="cart-badge" hidden></span>`;
  }
  return `<span id="cart-badge" class="cart-badge">${count}</span>`;
}

export function searchResultsHtml(
  results: Array<Product & { href: string }>,
): string {
  if (results.length === 0) {
    return `<div id="search-dropdown-results"><div class="search-empty">No results found</div></div>`;
  }

  const items = results
    .map(
      (item) => `
      <a class="search-item" href="${item.href}">
        <img
          src="${imgSrc(item.image_url, { width: 40, quality: 65 })}"
          alt=""
          width="40"
          height="40"
          loading="eager"
          decoding="async"
        />
        <span>${escapeHtml(item.name)}</span>
      </a>`,
    )
    .join("");

  return `<div id="search-dropdown-results">${items}</div>`;
}

export function emptySearchResultsHtml(): string {
  return `<div id="search-dropdown-results"></div>`;
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function loginFormFragment(error?: string) {
  return html`
    <div class="login-block">
      <p class="auth-title">Log in to place an order</p>
      ${error ? html`<p class="form-error">${error}</p>` : html``}
      <form method="post" action="/auth/login" class="auth-form">
        <input type="hidden" name="anonCart" class="anon-cart-field" value="{}" />
        <input
          type="text"
          name="username"
          placeholder="Username"
          autocomplete="username"
          required
          maxlength="50"
        />
        <input
          type="password"
          name="password"
          placeholder="Password"
          autocomplete="current-password"
          required
          maxlength="100"
        />
        <button type="submit" class="btn-primary" formaction="/auth/login">
          Log in
        </button>
        <button type="submit" class="btn-outline" formaction="/auth/signup">
          Create login
        </button>
      </form>
    </div>
  `;
}

function cartItemRow(item: CartLine, canRemove: boolean) {
  const cost = (Number(item.price) * item.quantity).toFixed(2);
  const href = `/products/${item.category_slug ?? "unknown"}/${item.subcategory_slug}/${item.slug}`;

  return html`
    <div class="cart-item">
      <a href="${href}" class="cart-item-info">
        <img
          src="${imgSrc(item.image_url, { width: 96, quality: 80 })}"
          alt=""
          width="96"
          height="96"
          loading="eager"
          decoding="async"
        />
        <div>
          <h2>${item.name}</h2>
          <p>${item.description}</p>
        </div>
      </a>
      <div class="cart-item-meta">
        <span>${item.quantity}</span>
        <span>$${Number(item.price).toFixed(2)} each</span>
        <strong>$${cost}</strong>
        ${canRemove
          ? html`
              <form
                data-on:submit__prevent="@post('/api/cart/remove', { contentType: 'form' })"
              >
                <input type="hidden" name="productSlug" value="${item.slug}" />
                <button type="submit" class="icon-btn" aria-label="Remove">
                  ×
                </button>
              </form>
            `
          : html`
              <button
                type="button"
                class="icon-btn"
                data-anon-remove="${item.slug}"
                aria-label="Remove"
              >
                ×
              </button>
            `}
      </div>
    </div>
  `;
}

export function orderCartRegion(
  items: CartLine[],
  user: AuthUser | null,
  opts: { anon?: boolean } = {},
) {
  const total = items.reduce(
    (sum, item) => sum + Number(item.price) * item.quantity,
    0,
  );
  const canRemove = !!user && !opts.anon;

  return html`
    <div id="order-cart-region">
      <div class="order-grid">
        <div class="order-items">
          ${items.length > 0
            ? html`
                <div class="delivery-note">
                  <p class="accent">Delivers in 2-4 weeks</p>
                  <p class="muted">Need this sooner?</p>
                </div>
                <div class="cart-list">
                  ${items.map((item) => cartItemRow(item, canRemove))}
                </div>
              `
            : html`<p>No items in cart</p>`}
        </div>
        <div class="order-summary">
          <div class="summary-box">
            <p class="summary-total">
              Merchandise <span>$${total.toFixed(2)}</span>
            </p>
            <p class="muted">Applicable shipping and tax will be added.</p>
          </div>
          ${user
            ? items.length > 0
              ? html`
                  <form method="post" action="/api/orders/place">
                    <button type="submit" class="btn-primary btn-block">
                      Place Order
                    </button>
                  </form>
                `
              : html``
            : loginFormFragment()}
        </div>
      </div>
    </div>
  `;
}

export function orderPage(
  items: CartLine[],
  user: AuthUser | null,
  opts: { anonBootstrap?: boolean } = {},
) {
  return html`
    <div class="order-page">
      <div class="page-heading">
        <h1>Order</h1>
      </div>
      ${opts.anonBootstrap
        ? html`
            <form
              id="anon-order-form"
              data-init="@post('/api/cart/anon-render', { contentType: 'form' })"
            >
              <input
                type="hidden"
                name="anonCart"
                class="anon-cart-field"
                value="{}"
              />
            </form>
            <div id="order-cart-region">
              <p class="muted">Loading cart…</p>
            </div>
          `
        : orderCartRegion(items, user)}
    </div>
  `;
}

export function orderHistoryPage(
  user: AuthUser | null,
  rows: OrderHistoryRow[],
) {
  if (!user) {
    return html`
      <div class="order-page">
        <div class="page-heading"><h1>Order History</h1></div>
        <p class="accent strong">Log in to view order history</p>
      </div>
    `;
  }

  return html`
    <div class="order-page">
      <div class="page-heading"><h1>Order History</h1></div>
      <div class="history-table-wrap">
        <table class="history-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>Last Order Date</th>
              <th>Purchase Order</th>
              <th>Qty / Total</th>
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
                      <td>
                        <a class="history-product" href="${href}">
                          <img
                            src="${imgSrc(row.image_url, {
                              width: 48,
                              quality: 65,
                            })}"
                            alt=""
                            width="48"
                            height="48"
                          />
                          <span>${row.product_name}</span>
                        </a>
                      </td>
                      <td>${row.created_at}</td>
                      <td>${row.po_number}</td>
                      <td>${row.quantity} / $${total}</td>
                    </tr>
                  `;
                })}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function orderCartRegionString(
  items: CartLine[],
  user: AuthUser | null,
  opts: { anon?: boolean } = {},
): string {
  // Render via html template then stringify for SSE patches.
  const node = orderCartRegion(items, user, opts);
  return Array.isArray(node) ? node.join("") : String(node);
}

export function addToCartMsgHtml(message: string): string {
  return `<p id="add-to-cart-msg" class="form-msg">${escapeHtml(message)}</p>`;
}
