import { html, raw } from "hono/html";
import type { Product } from "../../db/queries";
import { truncateSentences } from "../../lib/html";
import { imgSrc } from "../../lib/images";

export function ProductCard(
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
        <p class="product-card-desc">${truncateSentences(product.description)}</p>
      </div>
    </a>
  `;
}
