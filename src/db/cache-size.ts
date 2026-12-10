import type { CategoryTreeSubcollection } from "./catalog-cache";
import type { Product, SearchHit, Subcategory } from "./types";

/** Rough V8 string object overhead (bytes). Estimates are conservative, not exact. */
const STRING_OVERHEAD = 24;
const OBJECT_OVERHEAD = 48;

export function utf16Bytes(s: string): number {
  return STRING_OVERHEAD + s.length * 2;
}

export function cacheKeyBytes(key: string): number {
  return utf16Bytes(key);
}

export function estimateProduct(value: Product | null): number {
  if (!value) return 8;
  return (
    OBJECT_OVERHEAD +
    utf16Bytes(value.slug) +
    utf16Bytes(value.name) +
    utf16Bytes(value.description) +
    utf16Bytes(value.subcategory_slug) +
    utf16Bytes(value.category_slug ?? "") +
    utf16Bytes(value.image_url ?? "") +
    8
  );
}

export function estimateProductList(products: Product[]): number {
  return OBJECT_OVERHEAD + products.reduce((sum, p) => sum + estimateProduct(p), 0);
}

export function estimateSearchHits(hits: SearchHit[]): number {
  return (
    OBJECT_OVERHEAD +
    hits.reduce(
      (sum, h) =>
        sum +
        OBJECT_OVERHEAD +
        utf16Bytes(h.slug) +
        utf16Bytes(h.name) +
        utf16Bytes(h.subcategory_slug) +
        utf16Bytes(h.category_slug ?? "") +
        utf16Bytes(h.image_url ?? ""),
      0,
    )
  );
}

export function estimateSubcategory(value: Subcategory | null): number {
  if (!value) return 8;
  return (
    OBJECT_OVERHEAD +
    utf16Bytes(value.slug) +
    utf16Bytes(value.name) +
    utf16Bytes(value.image_url ?? "") +
    16
  );
}

export function estimateCategoryTree(tree: CategoryTreeSubcollection[]): number {
  return (
    OBJECT_OVERHEAD +
    tree.reduce((sum, sub) => {
      let n =
        OBJECT_OVERHEAD + utf16Bytes(sub.name) + utf16Bytes(sub.category_slug) + OBJECT_OVERHEAD;
      for (const sc of sub.subcategories) {
        n += estimateSubcategory(sc);
      }
      return sum + n;
    }, 0)
  );
}
