import { html } from "hono/html";
import { CategoryTile } from "../components/catalog/category-tile";
import type { Category } from "../db/queries";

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
      <header class="catalog-hero">
        <p class="catalog-eyebrow">StarMaster catalog</p>
        <h1 id="main-heading" class="catalog-banner" tabindex="-1">
          Explore
          <span class="catalog-stat">${productCount.toLocaleString()}</span>
          products
        </h1>
        <p class="catalog-lede">
          Browse by collection and category. HTML from the server, live cart and search on the wire.
        </p>
      </header>
      ${collections.map(
        (collection) => html`
          <section class="collection-section">
            <header class="collection-section-head">
              <h2>${collection.name}</h2>
            </header>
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
