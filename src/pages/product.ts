import { html } from "hono/html";
import { ProductCard } from "../components/catalog/product-card";
import type { Product } from "../db/queries";
import { imgSrc } from "../lib/images";

export function ProductPage(
  categorySlug: string,
  subcategorySlug: string,
  product: Product,
  related: Product[],
) {
  return html`
    <div class="product-detail">
      <h1 id="main-heading" tabindex="-1">${product.name}</h1>
      <div class="product-detail-main">
        <img
          class="product-hero"
          src="${imgSrc(product.image_url, { width: 256, quality: 80 })}"
          alt="${product.name}"
          width="256"
          height="256"
          loading="eager"
          fetchpriority="high"
          decoding="async"
        />
        <p class="product-description">${product.description}</p>
      </div>
      <p class="product-price">$${Number(product.price).toFixed(2)}</p>
      <div class="add-to-cart">
        <button
          type="button"
          class="btn-primary add-to-cart-btn"
          data-indicator="_addingToCart"
          data-attr:aria-busy="$_addingToCart"
          data-attr:disabled="$_addingToCart"
          data-attr:aria-label="$_addingToCart ? 'Adding…' : 'Add to cart'"
          data-class:is-loading="$_addingToCart"
          data-on:click="document.getElementById('add-to-cart-msg')?.replaceChildren(); @post('/api/cart/add?productSlug=${encodeURIComponent(product.slug)}')"
        >
          <span class="btn-label-slot" aria-hidden="true">
            <span class="btn-label-idle">Add to cart</span>
            <span class="btn-label-busy">
              <span class="btn-spinner"></span>
              Adding…
            </span>
          </span>
        </button>
        <p
          id="add-to-cart-msg"
          class="form-msg add-to-cart-msg"
          role="status"
          aria-live="polite"
        ></p>
      </div>
      ${
        related.length > 0
          ? html`
            <div class="related-products">
              <h2>Explore more products</h2>
              <div class="product-grid">
                ${related.map((p) => ProductCard(p, categorySlug, subcategorySlug, "lazy"))}
              </div>
            </div>
          `
          : html``
      }
    </div>
  `;
}
