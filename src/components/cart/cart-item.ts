import { html } from "hono/html";
import { CART_QUANTITY_MAX, type CartLine } from "../../db/queries";
import { imgSrc } from "../../lib/images";

export function CartItem(item: CartLine) {
  const cost = (Number(item.price) * item.quantity).toFixed(2);
  const unitPrice = Number(item.price).toFixed(2);
  const href = `/products/${item.category_slug ?? "unknown"}/${item.subcategory_slug}/${item.slug}`;
  const slugQ = encodeURIComponent(item.slug);
  const atMax = item.quantity >= CART_QUANTITY_MAX;

  return html`
    <div class="cart-item">
      <div class="cart-item-body">
        <a href="${href}" class="cart-item-info">
          <img
            src="${imgSrc(item.image_url, { width: 96, quality: 80 })}"
            alt=""
            width="96"
            height="96"
            loading="eager"
            decoding="async"
          />
          <div class="cart-item-copy">
            <h2>${item.name}</h2>
            <p class="cart-item-desc">${item.description}</p>
          </div>
        </a>
      </div>
      <div class="cart-item-footer">
        <div class="cart-qty" role="group" aria-label="Quantity for ${item.name}">
          <button
            type="button"
            class="cart-qty-btn cart-qty-btn--minus icon-start"
            data-on:click='@post("/api/cart/adjust?productSlug=${slugQ}&delta=-1")'
            aria-label="Decrease quantity"
          >
            <span class="visually-hidden">Decrease</span>
          </button>
          <span class="cart-qty-value" aria-live="polite">${item.quantity}</span>
          <button
            type="button"
            class="cart-qty-btn cart-qty-btn--plus icon-start"
            data-on:click='@post("/api/cart/adjust?productSlug=${slugQ}&delta=1")'
            aria-label="Increase quantity"
            ${atMax ? "disabled" : ""}
          >
            <span class="visually-hidden">Increase</span>
          </button>
        </div>
        <div class="cart-item-pricing">
          <span class="cart-item-unit muted">$${unitPrice} each</span>
          <span class="cart-item-line-total">$${cost}</span>
        </div>
        <form
          data-on:submit__prevent="@post('/api/cart/remove', { contentType: 'form' })"
          class="cart-item-remove"
        >
          <input type="hidden" name="productSlug" value="${item.slug}" />
          <button
            type="submit"
            class="icon-btn cart-item-remove-btn icon-start"
            aria-label="Remove ${item.name} from cart"
          >
            <span class="visually-hidden">Remove</span>
          </button>
        </form>
      </div>
    </div>
  `;
}
