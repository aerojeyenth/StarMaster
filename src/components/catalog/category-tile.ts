import { html, raw } from "hono/html";
import { imgSrc } from "../../lib/images";
import type { Category } from "../../db/queries";

export function CategoryTile(
  category: Category,
  loading: "eager" | "lazy" = "lazy",
  fetchPriority?: "high",
) {
  return html`
    <a class="category-tile" href="/products/${category.slug}">
      <img
        src="${imgSrc(category.image_url, { width: 48, quality: 65 })}"
        alt=""
        width="48"
        height="48"
        loading="${loading}"
        decoding="async"
        ${fetchPriority === "high" ? raw('fetchpriority="high"') : raw("")}
      />
      <span>${category.name}</span>
    </a>
  `;
}
