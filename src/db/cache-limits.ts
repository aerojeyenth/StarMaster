/** Total in-memory LRU budget for catalog/query caches. Set `LRU_CACHE_MAX_MB` (default 500). */
const TOTAL_BYTES = Math.max(
  64 * 1024 * 1024,
  Math.floor(Number(process.env.LRU_CACHE_MAX_MB ?? 500) * 1024 * 1024),
);

function share(fraction: number): number {
  return Math.floor(TOTAL_BYTES * fraction);
}

/** Per-cache byte ceilings (sum ≈ 98% of total; remainder is headroom). */
export const LRU_MAX_BYTES = {
  productBySlug: share(0.25),
  productsBySubcategory: share(0.35),
  relatedProducts: share(0.15),
  subcategoryBySlug: share(0.12),
  categoryTree: share(0.06),
  search: share(0.05),
} as const;

/** Hard entry caps so tiny rows cannot balloon entry count. */
export const LRU_MAX_ENTRIES = {
  productBySlug: 12_000,
  productsBySubcategory: 2_500,
  relatedProducts: 4_000,
  subcategoryBySlug: 15_000,
  categoryTree: 500,
  search: 5_000,
  session: 10_000,
  tabUser: 10_000,
} as const;
