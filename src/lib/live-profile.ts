/** Topics that may appear on long-lived `GET /live` subscriptions. */
export const PRINCIPAL_LIVE_TOPICS = [
  "cart.badge",
  "cart.feedback",
  "cart.lines",
  "orders.history",
  "search.dropdown",
  "wishlist.board",
  "wishlist.feedback",
] as const;
export type PrincipalLiveTopic = (typeof PRINCIPAL_LIVE_TOPICS)[number];

/** Full catalog of live topics (including page-scoped ones). */
export const LIVE_TOPICS = [
  "cart.badge",
  "cart.feedback",
  "cart.lines",
  "orders.history",
  "search.dropdown",
  "wishlist.board",
  "wishlist.feedback",
] as const;
export type LiveTopic = (typeof LIVE_TOPICS)[number];

/** Default topic bundles — each page picks a profile in layout. */
export const LIVE_PROFILES = {
  default: ["cart.badge", "search.dropdown"] as const,
  product: ["cart.badge", "search.dropdown", "cart.feedback", "wishlist.feedback"] as const,
  order: ["cart.badge", "cart.lines", "search.dropdown", "cart.feedback"] as const,
  history: ["cart.badge", "orders.history", "search.dropdown"] as const,
  wishlist: ["cart.badge", "search.dropdown", "wishlist.board"] as const,
} satisfies Record<string, readonly PrincipalLiveTopic[]>;

export type LiveProfile = keyof typeof LIVE_PROFILES;

export function topicsForProfile(profile: LiveProfile): readonly PrincipalLiveTopic[] {
  return LIVE_PROFILES[profile];
}

export function liveSubscribePath(profile: LiveProfile = "default"): string {
  const topics = topicsForProfile(profile).join(",");
  return `/live?topics=${encodeURIComponent(topics)}`;
}

const principalSet = new Set<string>(PRINCIPAL_LIVE_TOPICS);

export function parseLiveTopicsQuery(raw: string | undefined): PrincipalLiveTopic[] | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;

  const parts = trimmed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  const seen = new Set<string>();
  const out: PrincipalLiveTopic[] = [];
  for (const part of parts) {
    if (!principalSet.has(part)) return null;
    if (seen.has(part)) continue;
    seen.add(part);
    out.push(part as PrincipalLiveTopic);
  }
  return out;
}
