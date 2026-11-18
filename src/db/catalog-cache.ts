import { db, getMeta, setMeta } from "./client";
import type {
  Category,
  Collection,
  Subcategory,
  Subcollection,
} from "./types";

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

export type CatalogSnapshot = {
  seededAt: string | null;
  productCount: number;
  collections: Collection[];
  homeCollections: HomeCollection[];
  collectionsBySlug: Map<string, Collection>;
  categoriesBySlug: Map<string, Category>;
  categoriesByCollectionId: Map<number, Category[]>;
  categoryTrees: Map<string, CategoryTreeSubcollection[]>;
  subcategoriesBySlug: Map<string, Subcategory>;
};

let snapshot: CatalogSnapshot | null = null;
let loadedSeededAt: string | null | undefined;
let lastSeedCheckMs = 0;
const SEED_CHECK_INTERVAL_MS = 5_000;

const qAllCollections = db.query<Collection, []>(
  `SELECT id, name, slug FROM collections ORDER BY name ASC`,
);

const qAllCategories = db.query<Category, []>(
  `SELECT slug, name, collection_id, image_url, product_count
   FROM categories ORDER BY name ASC`,
);

const qAllSubcollections = db.query<Subcollection, []>(
  `SELECT id, name, category_slug FROM subcollections ORDER BY name ASC`,
);

const qAllSubcategories = db.query<Subcategory, []>(
  `SELECT slug, name, subcollection_id, image_url, product_count
   FROM subcategories ORDER BY name ASC`,
);

function loadSnapshot(seededAt: string | null): CatalogSnapshot {
  const collections = qAllCollections.all();
  const categories = qAllCategories.all();
  const subcollections = qAllSubcollections.all();
  const subcategories = qAllSubcategories.all();

  const collectionsBySlug = new Map(
    collections.map((c) => [c.slug, c] as const),
  );
  const categoriesBySlug = new Map(categories.map((c) => [c.slug, c] as const));
  const subcategoriesBySlug = new Map(
    subcategories.map((s) => [s.slug, s] as const),
  );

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
  const homeCollections = [...homeMap.values()];

  const subsByParent = new Map<number, Subcategory[]>();
  for (const sc of subcategories) {
    const list = subsByParent.get(sc.subcollection_id);
    if (list) list.push(sc);
    else subsByParent.set(sc.subcollection_id, [sc]);
  }

  const categoryTrees = new Map<string, CategoryTreeSubcollection[]>();
  for (const sub of subcollections) {
    const entry: CategoryTreeSubcollection = {
      ...sub,
      subcategories: subsByParent.get(sub.id) ?? [],
    };
    const list = categoryTrees.get(sub.category_slug);
    if (list) list.push(entry);
    else categoryTrees.set(sub.category_slug, [entry]);
  }

  const metaCount = getMeta("product_count");
  let productCount = metaCount != null ? Number(metaCount) : NaN;
  if (!Number.isFinite(productCount)) {
    productCount =
      db
        .query<{ count: number }, []>(`SELECT COUNT(*) AS count FROM products`)
        .get()?.count ?? 0;
    // Backfill meta for DBs seeded before product_count was written.
    setMeta("product_count", String(productCount));
  }

  return {
    seededAt,
    productCount,
    collections,
    homeCollections,
    collectionsBySlug,
    categoriesBySlug,
    categoriesByCollectionId,
    categoryTrees,
    subcategoriesBySlug,
  };
}

/** Taxonomy + home catalog snapshot. Reloads when meta.seeded_at changes. */
export function getCatalogSnapshot(): CatalogSnapshot {
  const now = Date.now();
  if (snapshot && now - lastSeedCheckMs < SEED_CHECK_INTERVAL_MS) {
    return snapshot;
  }
  lastSeedCheckMs = now;

  const seededAt = getMeta("seeded_at");
  if (snapshot && loadedSeededAt === seededAt) return snapshot;
  if (snapshot) hooks.onInvalidate?.();
  snapshot = loadSnapshot(seededAt);
  loadedSeededAt = seededAt;
  return snapshot;
}

export function invalidateCatalogCache(): void {
  snapshot = null;
  loadedSeededAt = undefined;
  lastSeedCheckMs = 0;
  hooks.onInvalidate?.();
}
