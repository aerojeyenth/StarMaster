import { html } from "hono/html";
import type { Category, Collection } from "../db/queries";
import { CategoryTile } from "../components/catalog/category-tile";

export function CollectionPage(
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
          return CategoryTile(
            category,
            index < 8 ? "eager" : "lazy",
            index === 0 ? "high" : undefined,
          );
        })}
      </div>
    </div>
  `;
}
