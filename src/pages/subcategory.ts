import { html } from "hono/html";
import { ProductCard } from "../components/catalog/product-card";
import type { Product, Subcategory } from "../db/queries";

export function SubcategoryPage(
  categorySlug: string,
  subcategory: Subcategory,
  products: Product[],
) {
  return html`
    <div class="catalog-page">
      <h1 id="main-heading" class="count-heading" tabindex="-1">
        ${
          products.length > 0
            ? html`${subcategory.product_count || products.length}
            ${(subcategory.product_count || products.length) === 1 ? "Product" : "Products"}`
            : html`No products for this subcategory`
        }
      </h1>
      ${
        products.length > 0
          ? html`
            <div class="product-grid">
              ${products.map((p, i) =>
                ProductCard(
                  p,
                  categorySlug,
                  subcategory.slug,
                  i < 12 ? "eager" : "lazy",
                  i === 0 ? "high" : undefined,
                ),
              )}
            </div>
          `
          : html``
      }
    </div>
  `;
}
