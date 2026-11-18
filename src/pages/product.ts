import { html } from "hono/html";
import { imgSrc } from "../lib/images";
import type { Product } from "../db/queries";
import { ProductCard } from "../components/catalog/product-card";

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
      <button
        type="button"
        class="btn-primary"
        data-on:click="@post('/api/cart/add?productSlug=${encodeURIComponent(product.slug)}')"
      >
        Add to cart
      </button>
      <p
        id="add-to-cart-msg"
        class="form-msg"
        role="status"
        aria-live="polite"
      ></p>
      ${related.length > 0
        ? html`
            <div class="related-products">
              <h2>Explore more products</h2>
              <div class="product-grid">
                ${related.map((p) =>
                  ProductCard(p, categorySlug, subcategorySlug, "lazy"),
                )}
              </div>
            </div>
          `
        : html``}
    </div>
  `;
}
