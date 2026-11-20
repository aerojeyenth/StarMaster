/** Shared Speculation Rules JSON for catalog navigation (prefetch-only, moderate eagerness). */
export const CATALOG_SPECULATION_RULES = {
  tag: "starmaster-catalog-nav",
  prefetch: [
    {
      where: {
        and: [
          { href_matches: "/*" },
          { not: { href_matches: "/order" } },
          { not: { href_matches: "/order-history" } },
          { not: { href_matches: "/architecture" } },
          { not: { selector_matches: "[download]" } },
          { not: { selector_matches: "[rel~=nofollow]" } },
        ],
      },
      eagerness: "moderate",
    },
  ],
} as const;

export function speculationRulesJson(): string {
  return JSON.stringify(CATALOG_SPECULATION_RULES);
}

/** Path prefixes mirrored in CATALOG_SPECULATION_RULES and speculation-fallback.js exclusions. */
export const SPECULATION_EXCLUDED_PATH_PREFIXES = [
  "/order",
  "/order-history",
  "/architecture",
] as const;

export function isSpeculationPrefetchExcluded(pathname: string): boolean {
  for (const prefix of SPECULATION_EXCLUDED_PATH_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return true;
  }
  return false;
}
