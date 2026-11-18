import { html } from "hono/html";
import type { Category, Subcategory } from "../db/queries";
import { imgSrc } from "../lib/images";

export function CategoryPage(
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
        ${
          category.product_count > 0
            ? html`${category.product_count.toLocaleString()}
            ${category.product_count === 1 ? "Product" : "Products"}`
            : html`${category.name}`
        }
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
