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
  const collectionCount = collections.length;
  let categoryCount = 0;
  for (const collection of collections) {
    categoryCount += collection.categories.length;
  }

  let imageCount = 0;
  return html`
    <div class="catalog-page">
      <header class="catalog-hero">
        <div class="catalog-hero-copy">
          <p class="catalog-eyebrow">Meridian index</p>
          <h1 id="main-heading" class="catalog-banner" tabindex="-1">
            Browse the
            <span class="catalog-stat">${productCount.toLocaleString()}</span>
            -SKU catalog
          </h1>
          <p class="catalog-lede">
            Server-rendered shelves, live cart and search over the wire—built for speed, not
            spinners.
          </p>
        </div>
        <aside class="catalog-hero-aside" aria-label="Catalog totals">
          <dl class="catalog-kpis">
            <div class="catalog-kpi">
              <dt>Products</dt>
              <dd>${productCount.toLocaleString()}</dd>
            </div>
            <div class="catalog-kpi">
              <dt>Collections</dt>
              <dd>${collectionCount.toLocaleString()}</dd>
            </div>
            <div class="catalog-kpi">
              <dt>Categories</dt>
              <dd>${categoryCount.toLocaleString()}</dd>
            </div>
          </dl>
        </aside>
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
