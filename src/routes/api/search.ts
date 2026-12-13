import type { Context } from "hono";
import { Hono } from "hono";
import { EmptySearchResultsHtml, SearchResultsHtml } from "@/components/search/search-results";
import { searchProducts } from "@/db/queries";
import { type AppVariables, pageStreamKeyFromContext } from "@/lib/auth";
import { liveBus, sseElementPatches } from "@/lib/datastar";
import { publishSearchDropdownUpdate } from "@/lib/live-publish";
import { isDatastarRequest } from "./_shared";

export const searchRoutes = new Hono<{ Variables: AppVariables }>();

function searchTermFromRequest(c: Context<{ Variables: AppVariables }>): string {
  const fromQuery = (c.req.query("q") ?? "").trim();
  if (fromQuery) return fromQuery;
  const signals = c.req.query("datastar");
  if (signals) {
    try {
      const q = (JSON.parse(signals) as Record<string, unknown>).q;
      if (typeof q === "string") return q.trim();
    } catch {
      return "";
    }
  }
  return "";
}

searchRoutes.get("/api/search", async (c) => {
  const q = searchTermFromRequest(c);
  const pageKey = pageStreamKeyFromContext(c);

  const html = !q
    ? EmptySearchResultsHtml()
    : SearchResultsHtml(
        searchProducts(q).map((p) => ({
          ...p,
          href: `/products/${p.category_slug ?? "unknown"}/${p.subcategory_slug}/${p.slug}`,
        })),
      );

  if (pageKey && liveBus.hasSubscribers(pageKey, "search.dropdown")) {
    await publishSearchDropdownUpdate(pageKey, html);
    return c.body(null, 204);
  }
  if (isDatastarRequest(c)) {
    return sseElementPatches(c, [{ html, mode: "replace" }]);
  }

  return c.body(null, 204);
});
