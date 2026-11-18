import { html, raw } from "hono/html";
import { imgSrc } from "../lib/images";
import type {
  Category,
  Collection,
  Product,
  Subcategory,
} from "../db/queries";

export function productCard(
  product: Product,
  categorySlug: string,
  subcategorySlug: string,
  loading: "eager" | "lazy" = "lazy",
  fetchPriority?: "high",
) {
  return html`
    <a
      class="product-card"
      href="/products/${categorySlug}/${subcategorySlug}/${product.slug}"
    >
      <img
        src="${imgSrc(product.image_url, { width: 48, quality: 65 })}"
        alt=""
        width="48"
        height="48"
        loading="${loading}"
        decoding="async"
        ${fetchPriority === "high" ? raw('fetchpriority="high"') : raw("")}
      />
      <div class="product-card-body">
        <div class="product-card-name">${product.name}</div>
        <p class="product-card-desc">${product.description}</p>
      </div>
    </a>
  `;
}

export function homeView(
  collections: Array<{
    name: string;
    slug: string;
    categories: Category[];
  }>,
  productCount: number,
) {
  let imageCount = 0;
  return html`
    <div class="catalog-page">
      <h1 id="main-heading" class="catalog-banner" tabindex="-1">
        Explore ${productCount.toLocaleString()} products
      </h1>
      ${collections.map(
        (collection) => html`
          <section class="collection-section">
            <h2>${collection.name}</h2>
            <div class="category-grid">
              ${collection.categories.map((category) => {
                const index = imageCount++;
                const loading = index < 8 ? "eager" : "lazy";
                return html`
                  <a class="category-tile" href="/products/${category.slug}">
                    <img
                      src="${imgSrc(category.image_url, { width: 48, quality: 65 })}"
                      alt=""
                      width="48"
                      height="48"
                      loading="${loading}"
                      decoding="async"
                      ${index === 0 ? raw('fetchpriority="high"') : raw("")}
                    />
                    <span>${category.name}</span>
                  </a>
                `;
              })}
            </div>
          </section>
        `,
      )}
    </div>
  `;
}

export function collectionView(
  collection: Collection,
  categories: Category[],
) {
  let imageCount = 0;
  return html`
    <div class="catalog-page">
      <h1 id="main-heading" tabindex="-1">${collection.name}</h1>
      <div class="category-grid">
        ${categories.map((category) => {
          const index = imageCount++;
          const loading = index < 8 ? "eager" : "lazy";
          return html`
            <a class="category-tile" href="/products/${category.slug}">
              <img
                src="${imgSrc(category.image_url, { width: 48, quality: 65 })}"
                alt=""
                width="48"
                height="48"
                loading="${loading}"
                decoding="async"
                ${index === 0 ? raw('fetchpriority="high"') : raw("")}
              />
              <span>${category.name}</span>
            </a>
          `;
        })}
      </div>
    </div>
  `;
}

export function categoryView(
  category: Category,
  subcollections: Array<{
    id: number;
    name: string;
    subcategories: Subcategory[];
  }>,
) {
  return html`
    <div class="catalog-page">
      <h1 id="main-heading" class="count-heading" tabindex="-1">
        ${category.product_count > 0
          ? html`${category.product_count.toLocaleString()}
            ${category.product_count === 1 ? "Product" : "Products"}`
          : html`${category.name}`}
      </h1>
      ${subcollections.map(
        (sub) => html`
          <section class="subcollection-section">
            <h2>${sub.name}</h2>
            <div class="subcategory-grid">
              ${sub.subcategories.map(
                (sc) => html`
                  <a
                    class="subcategory-card"
                    href="/products/${category.slug}/${sc.slug}"
                  >
                    <img
                      src="${imgSrc(sc.image_url, { width: 48, quality: 65 })}"
                      alt=""
                      width="48"
                      height="48"
                      loading="eager"
                      decoding="async"
                    />
                    <span>${sc.name}</span>
                  </a>
                `,
              )}
            </div>
          </section>
        `,
      )}
    </div>
  `;
}

export function subcategoryView(
  categorySlug: string,
  subcategory: Subcategory,
  products: Product[],
) {
  return html`
    <div class="catalog-page">
      <h1 id="main-heading" class="count-heading" tabindex="-1">
        ${products.length > 0
          ? html`${subcategory.product_count || products.length}
            ${(subcategory.product_count || products.length) === 1
              ? "Product"
              : "Products"}`
          : html`No products for this subcategory`}
      </h1>
      ${products.length > 0
        ? html`
            <div class="product-grid">
              ${products.map((p, i) =>
                productCard(
                  p,
                  categorySlug,
                  subcategory.slug,
                  i < 12 ? "eager" : "lazy",
                  i === 0 ? "high" : undefined,
                ),
              )}
            </div>
          `
        : html``}
    </div>
  `;
}

export function productDetailView(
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
                  productCard(p, categorySlug, subcategorySlug, "lazy"),
                )}
              </div>
            </div>
          `
        : html``}
    </div>
  `;
}

export function notFoundView(message = "Page not found") {
  return html`
    <div class="catalog-page">
      <h1 id="main-heading" tabindex="-1">404</h1>
      <p>${message}</p>
      <a href="/">Back home</a>
    </div>
  `;
}

export function seedingView() {
  return html`
    <div class="catalog-page">
      <h1 id="main-heading" tabindex="-1">Initializing catalog…</h1>
      <p>The product database is being imported. Refresh in a moment.</p>
    </div>
  `;
}
