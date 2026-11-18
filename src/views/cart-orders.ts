import { html } from "hono/html";
import { imgSrc } from "../lib/images";
import { isRegisteredUser, type AuthUser } from "../lib/auth";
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
    return `<div id="search-dropdown-results" role="listbox" aria-label="Search results"><div class="search-empty" role="option" aria-disabled="true">No results found</div></div>`;
  }

  const items = results
    .map(
      (item, index) => `
      <a
        class="search-item"
        id="search-option-${index}"
        role="option"
        href="${item.href}"
      >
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

  return `<div id="search-dropdown-results" role="listbox" aria-label="Search results">${items}</div>`;
}

export function emptySearchResultsHtml(): string {
  return `<div id="search-dropdown-results" role="listbox" aria-label="Search results"></div>`;
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function usernameField(id: string) {
  return html`
    <div class="field">
      <label for="${id}">Username</label>
      <input
        id="${id}"
        type="text"
        name="username"
        autocomplete="username"
        autocorrect="off"
        autocapitalize="none"
        spellcheck="false"
        enterkeyhint="next"
        required
        maxlength="50"
      />
    </div>
  `;
}

function passwordField(
  id: string,
  autocomplete: "current-password" | "new-password",
) {
  return html`
    <div class="field">
      <label for="${id}">Password</label>
      <input
        id="${id}"
        type="password"
        name="password"
        autocomplete="${autocomplete}"
        enterkeyhint="done"
        required
        maxlength="100"
      />
    </div>
  `;
}

export function loginFormFragment(error?: string) {
  return html`
    <div class="login-block">
      <p class="auth-title" id="order-login-title">Log in to place an order</p>
      ${error ? html`<p class="form-error" role="alert">${error}</p>` : html``}
      <form
        method="post"
        action="/auth/login"
        class="auth-form"
        aria-labelledby="order-login-title"
      >
        ${usernameField("order-login-username")}
        ${passwordField("order-login-password", "current-password")}
        <button type="submit" class="btn-primary">Log in</button>
      </form>
      <p class="auth-title" id="order-signup-title">Create login</p>
      <form
        method="post"
        action="/auth/signup"
        class="auth-form"
        aria-labelledby="order-signup-title"
      >
        ${usernameField("order-signup-username")}
        ${passwordField("order-signup-password", "new-password")}
        <button type="submit" class="btn-outline">Create login</button>
      </form>
    </div>
  `;
}

function cartItemRow(item: CartLine) {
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
        <form
          data-on:submit__prevent="@post('/api/cart/remove', { contentType: 'form' })"
        >
          <input type="hidden" name="productSlug" value="${item.slug}" />
          <button
            type="submit"
            class="icon-btn"
            aria-label="Remove ${item.name} from cart"
          >
            <span aria-hidden="true">×</span>
          </button>
        </form>
      </div>
    </div>
  `;
}

export function orderCartRegion(items: CartLine[], user: AuthUser | null) {
  const total = items.reduce(
    (sum, item) => sum + Number(item.price) * item.quantity,
    0,
  );
  const registered = isRegisteredUser(user);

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
                  ${items.map((item) => cartItemRow(item))}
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
          ${registered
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

export function orderPage(items: CartLine[], user: AuthUser | null) {
  // Stable wrapper holds the order-cart SSE subscription so morphing
  // #order-cart-region does not tear down / reopen the stream.
  return html`
    <div class="order-page">
      <div class="page-heading">
        <h1 id="main-heading" tabindex="-1">Order</h1>
      </div>
      <div
        data-init="@get('/api/sse/cart?channel=order-cart', { openWhenHidden: true, requestCancellation: window.sseController() })"
      >
        ${orderCartRegion(items, user)}
      </div>
    </div>
  `;
}

export function orderHistoryPage(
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

export function orderCartRegionString(
  items: CartLine[],
  user: AuthUser | null,
): string {
  // Render via html template then stringify for SSE patches.
  const node = orderCartRegion(items, user);
  return Array.isArray(node) ? node.join("") : String(node);
}

export function addToCartMsgHtml(message: string): string {
  return `<p id="add-to-cart-msg" class="form-msg" role="status" aria-live="polite">${escapeHtml(message)}</p>`;
}
