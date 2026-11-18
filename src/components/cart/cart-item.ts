import { html } from "hono/html";
import type { CartLine } from "../../db/queries";
import { imgSrc } from "../../lib/images";

export function CartItem(item: CartLine) {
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
