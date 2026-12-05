import { html, raw } from "hono/html";
import { ProductCard } from "@/components/catalog/product-card";
import { AddToWishlistBtnHtml } from "@/components/wishlist/add-to-wishlist-btn";
import type { Product } from "@/db/queries";
import type { AuthUser } from "@/lib/auth";
import { isRegisteredUser } from "@/lib/auth";
import { encodeQueryComponent } from "@/lib/html";
import { imgSrc } from "@/lib/images";

export function ProductPage(
  categorySlug: string,
  subcategorySlug: string,
  product: Product,
  related: Product[],
  user: AuthUser | null,
  onWishlist = false,
) {
  const showWishlist = isRegisteredUser(user);
  return html`
    <div class="product-detail">
      <h1 id="main-heading" tabindex="-1">${product.name}</h1>
      <div class="product-detail-main">
        <img
          class="product-hero"
          src="${imgSrc(product.image_url, { width: 128, quality: 80 })}"
          alt="${product.name}"
          width="128"
          height="128"
          loading="eager"
          fetchpriority="high"
          decoding="async"
        />
        <div class="product-detail-info">
          <p class="product-description">${product.description}</p>
          <p class="product-price">$${Number(product.price).toFixed(2)}</p>
        </div>
        <div class="product-actions">
          <div class="add-to-cart">
            <button
              type="button"
              class="btn-primary add-to-cart-btn icon-start"
              data-indicator="_addingToCart"
              data-attr:aria-busy="$_addingToCart"
              data-on:mousedown='@post("/api/cart/add?productSlug=${encodeQueryComponent(product.slug)}")'
            >
              Add to cart
            </button>
            <p
              id="add-to-cart-msg"
              class="form-msg add-to-cart-msg"
              role="status"
              aria-live="polite"
            ></p>
          </div>
          ${
            showWishlist
              ? html`
                <div class="add-to-wishlist">
                  ${raw(AddToWishlistBtnHtml(product.slug, onWishlist))}
                  <p
                    id="add-to-wishlist-msg"
                    class="form-msg add-to-wishlist-msg"
                    role="status"
                    aria-live="polite"
                  ></p>
                </div>
              `
              : raw("")
          }
        </div>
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
