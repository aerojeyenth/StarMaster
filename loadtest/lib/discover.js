import http from "k6/http";
import { check } from "k6";

const CATEGORY_PATH_RE = /href="(\/products\/[a-z0-9-]+)"/gi;
const SUBCATEGORY_PATH_RE = /href="(\/products\/[a-z0-9-]+\/[a-z0-9-]+)"/gi;
const PRODUCT_PATH_RE = /href="(\/products\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+)"/gi;

const RESERVED_TOP_LEVEL = new Set([
  "api",
  "img",
  "auth",
  "architecture",
  "order",
  "order-history",
  "products",
  "styles.css",
  "datastar.js",
  "datastar-persist-scroll.js",
  "datastar-star-navigate.js",
  "theme.js",
  "popover.min.js",
  "placeholder.svg",
  "healthz",
]);

const FALLBACK = {
  collections: ["/craft-supplies", "/painting-supplies", "/paper-and-pads"],
  categories: [
    "/products/acrylic-paints",
    "/products/watercolor-paints",
    "/products/sketch-pads",
  ],
  products: [],
};

function uniqueSorted(items) {
  return [...new Set(items)].sort();
}

function extractMatches(html, re) {
  const out = [];
  re.lastIndex = 0;
  let m = re.exec(html);
  while (m) {
    out.push(m[1]);
    m = re.exec(html);
  }
  return out;
}

/**
 * Fetch live HTML and build URL pools for k6 iterations.
 * @param {string} baseUrl
 */
export function discoverPaths(baseUrl) {
  const res = http.get(`${baseUrl}/`, {
    tags: { name: "setup:home" },
    timeout: "60s",
  });

  check(res, {
    "setup: home is 200": (r) => r.status === 200,
  });

  const html = res.body || "";

  const collections = uniqueSorted(
    extractMatches(html, /href="\/([a-z0-9][a-z0-9-]*)"/gi).filter(
      (slug) => !RESERVED_TOP_LEVEL.has(slug) && !slug.includes("."),
    ),
  ).map((slug) => `/${slug}`);

  const categories = uniqueSorted(extractMatches(html, CATEGORY_PATH_RE));
  let products = uniqueSorted(extractMatches(html, PRODUCT_PATH_RE));

  // Home often only links categories; drill category → subcategory for product URLs.
  if (products.length < 5 && categories.length > 0) {
    const categoryPath = categories[0];
    const catRes = http.get(`${baseUrl}${categoryPath}`, {
      tags: { name: "setup:category" },
      timeout: "60s",
    });
    if (catRes.status === 200) {
      const catHtml = catRes.body || "";
      products = uniqueSorted(products.concat(extractMatches(catHtml, PRODUCT_PATH_RE)));
      const subcats = extractMatches(catHtml, SUBCATEGORY_PATH_RE);
      if (products.length < 5 && subcats.length > 0) {
        const subRes = http.get(`${baseUrl}${subcats[0]}`, {
          tags: { name: "setup:subcategory" },
          timeout: "60s",
        });
        if (subRes.status === 200) {
          products = uniqueSorted(
            products.concat(extractMatches(subRes.body || "", PRODUCT_PATH_RE)),
          );
        }
      }
    }
  }

  return {
    collections: collections.length >= 3 ? collections : FALLBACK.collections,
    categories: categories.length >= 3 ? categories : FALLBACK.categories,
    products,
  };
}

export function pickRandom(pool) {
  if (!pool || pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function slugFromProductPath(productPath) {
  if (!productPath) return null;
  const parts = productPath.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? null;
}