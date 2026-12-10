import { LRU_MAX_BYTES, LRU_MAX_ENTRIES } from "./cache-limits";
import { estimateCategoryTree, estimateSubcategory } from "./cache-size";
import { dbRead, getMeta, setMeta } from "./client";
import { LruCache } from "./lru";
import type { Category, Collection, Subcategory, Subcollection } from "./types";

type CatalogCacheHooks = {
  onInvalidate?: () => void;
};

const hooks: CatalogCacheHooks = {};

/** Register listeners cleared when the taxonomy snapshot reloads. */
export function onCatalogInvalidate(fn: () => void): void {
  hooks.onInvalidate = fn;
}

export type HomeCollection = {
  name: string;
  slug: string;
  categories: Category[];
};

export type CategoryTreeSubcollection = Subcollection & {
  subcategories: Subcategory[];
};

/** Collections + categories only — used on every HTML page (sidebar / home). */
export type CatalogSnapshot = {
  seededAt: string | null;
  productCount: number;
  collections: Collection[];
  homeCollections: HomeCollection[];
  collectionsBySlug: Map<string, Collection>;
  categoriesBySlug: Map<string, Category>;
  categoriesByCollectionId: Map<number, Category[]>;
};

let navSnapshot: CatalogSnapshot | null = null;
let loadedSeededAt: string | null | undefined;
let lastSeedCheckMs = 0;
const SEED_CHECK_INTERVAL_MS = 5_000;

const categoryTreeCache = new LruCache<string, CategoryTreeSubcollection[]>({
  maxEntries: LRU_MAX_ENTRIES.categoryTree,
  maxBytes: LRU_MAX_BYTES.categoryTree,
  sizeOf: estimateCategoryTree,
});

const subcategoryBySlugCache = new LruCache<string, Subcategory | null>({
  maxEntries: LRU_MAX_ENTRIES.subcategoryBySlug,
  maxBytes: LRU_MAX_BYTES.subcategoryBySlug,
  sizeOf: estimateSubcategory,
});

const qAllCollections = dbRead.query<Collection, []>(
  `SELECT id, name, slug FROM collections ORDER BY name ASC`,
);

const qAllCategories = dbRead.query<Category, []>(
  `SELECT slug, name, collection_id, image_url, product_count
   FROM categories ORDER BY name ASC`,
);

const qSubcollectionsByCategory = dbRead.query<Subcollection, [string]>(
  `SELECT id, name, category_slug FROM subcollections WHERE category_slug = ? ORDER BY name ASC`,
);

const qSubcategoriesBySubcollection = dbRead.query<Subcategory, [number]>(
  `SELECT slug, name, subcollection_id, image_url, product_count
   FROM subcategories WHERE subcollection_id = ? ORDER BY name ASC`,
);

const qSubcategoryBySlug = dbRead.query<Subcategory, [string]>(
  `SELECT slug, name, subcollection_id, image_url, product_count
   FROM subcategories WHERE slug = ?`,
);

function readProductCount(): number {
  const metaCount = getMeta("product_count");
  let productCount = metaCount != null ? Number(metaCount) : NaN;
  if (!Number.isFinite(productCount)) {
    productCount =
      dbRead.query<{ count: number }, []>(`SELECT COUNT(*) AS count FROM products`).get()?.count ??
      0;
    setMeta("product_count", String(productCount));
  }
  return productCount;
}

function loadNavSnapshot(seededAt: string | null): CatalogSnapshot {
  const collections = qAllCollections.all();
  const categories = qAllCategories.all();

  const collectionsBySlug = new Map(collections.map((c) => [c.slug, c] as const));
  const categoriesBySlug = new Map(categories.map((c) => [c.slug, c] as const));

  const categoriesByCollectionId = new Map<number, Category[]>();
  for (const category of categories) {
    const list = categoriesByCollectionId.get(category.collection_id);
    if (list) list.push(category);
    else categoriesByCollectionId.set(category.collection_id, [category]);
  }

  const homeMap = new Map<string, HomeCollection>();
  for (const collection of collections) {
    homeMap.set(collection.slug, {
      name: collection.name,
      slug: collection.slug,
      categories: categoriesByCollectionId.get(collection.id) ?? [],
    });
  }

  return {
    seededAt,
    productCount: readProductCount(),
    collections,
    homeCollections: [...homeMap.values()],
    collectionsBySlug,
    categoriesBySlug,
    categoriesByCollectionId,
  };
}

function clearDerivedCaches(): void {
  categoryTreeCache.clear();
  subcategoryBySlugCache.clear();
}

/** Sidebar / home taxonomy. Reloads when meta.seeded_at changes. */
export function getCatalogSnapshot(): CatalogSnapshot {
  const now = Date.now();
  if (navSnapshot && now - lastSeedCheckMs < SEED_CHECK_INTERVAL_MS) {
    return navSnapshot;
  }
  lastSeedCheckMs = now;

  const seededAt = getMeta("seeded_at");
  if (navSnapshot && loadedSeededAt === seededAt) return navSnapshot;
  if (navSnapshot) {
    hooks.onInvalidate?.();
    clearDerivedCaches();
  }
  navSnapshot = loadNavSnapshot(seededAt);
  loadedSeededAt = seededAt;
  return navSnapshot;
}

/** Preload nav snapshot before the first user request. */
export function warmCatalogCache(): void {
  getCatalogSnapshot();
}

/** Subcollections + subcategories for one category page (not full catalog). */
export function getCategoryTree(categorySlug: string): CategoryTreeSubcollection[] {
  getCatalogSnapshot();
  const cached = categoryTreeCache.get(categorySlug);
  if (cached) return cached;

  const subcollections = qSubcollectionsByCategory.all(categorySlug);
  const tree: CategoryTreeSubcollection[] = subcollections.map((sub) => ({
    ...sub,
    subcategories: qSubcategoriesBySubcollection.all(sub.id),
  }));
  categoryTreeCache.set(categorySlug, tree);
  return tree;
}

/** Breadcrumb / subcategory pages — single row, not 40k-row scan. */
export function getSubcategoryBySlug(slug: string): Subcategory | null {
  getCatalogSnapshot();
  const cached = subcategoryBySlugCache.get(slug);
  if (cached !== undefined) return cached;

  const row = qSubcategoryBySlug.get(slug) ?? null;
  subcategoryBySlugCache.set(slug, row);
  return row;
}

export function invalidateCatalogCache(): void {
  navSnapshot = null;
  loadedSeededAt = undefined;
  lastSeedCheckMs = 0;
  clearDerivedCaches();
  hooks.onInvalidate?.();
}
