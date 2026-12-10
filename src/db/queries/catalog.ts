import { LRU_MAX_BYTES, LRU_MAX_ENTRIES } from "../cache-limits";
import { estimateProduct, estimateProductList, estimateSearchHits } from "../cache-size";
import {
  getCatalogSnapshot,
  getCategoryTree,
  getSubcategoryBySlug,
  onCatalogInvalidate,
} from "../catalog-cache";
import { dbRead } from "../client";
import { LruCache } from "../lru";
import type { Product, SearchHit } from "../types";

const RELATED_PRODUCT_LIMIT = 24;

const productBySlugCache = new LruCache<string, Product | null>({
  maxEntries: LRU_MAX_ENTRIES.productBySlug,
  maxBytes: LRU_MAX_BYTES.productBySlug,
  sizeOf: estimateProduct,
});

const searchCache = new LruCache<string, SearchHit[]>({
  maxEntries: LRU_MAX_ENTRIES.search,
  maxBytes: LRU_MAX_BYTES.search,
  sizeOf: estimateSearchHits,
});

const relatedProductsCache = new LruCache<string, Product[]>({
  maxEntries: LRU_MAX_ENTRIES.relatedProducts,
  maxBytes: LRU_MAX_BYTES.relatedProducts,
  sizeOf: estimateProductList,
});

const productsBySubcategoryCache = new LruCache<string, Product[]>({
  maxEntries: LRU_MAX_ENTRIES.productsBySubcategory,
  maxBytes: LRU_MAX_BYTES.productsBySubcategory,
  sizeOf: estimateProductList,
});

onCatalogInvalidate(() => {
  productBySlugCache.clear();
  searchCache.clear();
  relatedProductsCache.clear();
  productsBySubcategoryCache.clear();
});

const qProductsBySubcategory = dbRead.query<Product, [string]>(
  `SELECT slug, name, description, price, subcategory_slug, category_slug, image_url
   FROM products WHERE subcategory_slug = ? ORDER BY slug ASC`,
);

const qRelatedProducts = dbRead.query<Product, [string, string, string, number]>(
  `SELECT slug, name, description, price, subcategory_slug, category_slug, image_url
   FROM products
   WHERE subcategory_slug = ?1 AND slug != ?2
   ORDER BY (slug > ?3) DESC, slug ASC
   LIMIT ?4`,
);

const qProductBySlug = dbRead.query<Product, [string]>(
  `SELECT slug, name, description, price, subcategory_slug, category_slug, image_url
   FROM products WHERE slug = ?`,
);

const qSearchPrefix = dbRead.query<SearchHit, [string]>(
  `SELECT slug, name, subcategory_slug, category_slug, image_url
   FROM products
   WHERE name LIKE ? COLLATE NOCASE
   ORDER BY name COLLATE NOCASE ASC
   LIMIT 10`,
);

const qSearchFts = dbRead.query<SearchHit, [string]>(
  `SELECT p.slug, p.name, p.subcategory_slug, p.category_slug, p.image_url
   FROM products_fts f
   JOIN products p ON p.rowid = f.rowid
   WHERE products_fts MATCH ?
   LIMIT 10`,
);

export function getCollections() {
  return getCatalogSnapshot().collections;
}

export function getHomeCatalog() {
  const snap = getCatalogSnapshot();
  return {
    collections: snap.homeCollections,
    productCount: snap.productCount,
  };
}

export function getCollectionDetails(slug: string) {
  const snap = getCatalogSnapshot();
  const collection = snap.collectionsBySlug.get(slug);
  if (!collection) return null;
  return {
    collection,
    categories: snap.categoriesByCollectionId.get(collection.id) ?? [],
  };
}

export function getCategoryDetails(slug: string) {
  const snap = getCatalogSnapshot();
  const category = snap.categoriesBySlug.get(slug);
  if (!category) return null;
  return {
    category,
    subcollections: getCategoryTree(slug),
  };
}

export function getSubcategoryDetails(slug: string) {
  const subcategory = getSubcategoryBySlug(slug);
  if (!subcategory) return null;

  const cachedProducts = productsBySubcategoryCache.get(slug);
  if (cachedProducts) {
    return { subcategory, products: cachedProducts };
  }
  const products = qProductsBySubcategory.all(slug);
  productsBySubcategoryCache.set(slug, products);
  return { subcategory, products };
}

export function getProductDetails(slug: string) {
  const cached = productBySlugCache.get(slug);
  if (cached !== undefined) return cached;

  const product = qProductBySlug.get(slug) ?? null;
  productBySlugCache.set(slug, product);
  return product;
}

export function getRelatedProducts(subcategorySlug: string, excludeSlug: string) {
  const cacheKey = `${subcategorySlug}\0${excludeSlug}`;
  const cached = relatedProductsCache.get(cacheKey);
  if (cached) return cached;

  const products = qRelatedProducts.all(
    subcategorySlug,
    excludeSlug,
    excludeSlug,
    RELATED_PRODUCT_LIMIT,
  );
  relatedProductsCache.set(cacheKey, products);
  return products;
}

export function searchProducts(term: string): SearchHit[] {
  const q = term.trim();
  if (!q) return [];

  const cacheKey = q.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  let results: SearchHit[];
  if (q.length <= 2) {
    results = qSearchPrefix.all(`${q}%`);
  } else {
    const ftsQuery = q
      .split(/\s+/)
      .filter(Boolean)
      .map((token) => `"${token.replace(/"/g, "")}"*`)
      .join(" ");

    if (!ftsQuery) {
      results = [];
    } else {
      try {
        results = qSearchFts.all(ftsQuery);
      } catch {
        results = qSearchPrefix.all(`${q}%`);
      }
    }
  }

  searchCache.set(cacheKey, results);
  return results;
}

/** Fault prefix + FTS index pages into the OS cache before the first user keystroke. */
export function warmSearchCache(): void {
  try {
    qSearchPrefix.all("a%");
  } catch {
    /* ignore warm failures */
  }
  try {
    qSearchFts.all('"star"*');
  } catch {
    /* ignore warm failures */
  }
}

export function getProductsBySlugs(slugs: string[]): Product[] {
  if (slugs.length === 0) return [];
  const placeholders = slugs.map(() => "?").join(",");
  return dbRead
    .query<Product, string[]>(
      `SELECT slug, name, description, price, subcategory_slug, category_slug, image_url
       FROM products WHERE slug IN (${placeholders})`,
    )
    .all(...slugs);
}
