import { html } from "hono/html";
import type { Category } from "../db/queries";
import { CategoryTile } from "../components/catalog/category-tile";

export function HomePage(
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
                return CategoryTile(
                  category,
                  index < 8 ? "eager" : "lazy",
                  index === 0 ? "high" : undefined,
                );
              })}
            </div>
          </section>
        `,
      )}
    </div>
  `;
}
