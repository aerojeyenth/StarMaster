import type { Context } from "hono";
import { stream } from "hono/streaming";
import { layoutStreamParts } from "@/components/layout/document";
import { findUserByTabId, getCartCount, getCollections } from "@/db/queries";
import { type AppVariables, isRegisteredUser, mintPageInstanceId } from "@/lib/auth";
import { collectionSlugForCategorySlug } from "@/lib/breadcrumbs";
import { metaDescription } from "@/lib/html";
import { requestPerf } from "@/lib/perf";
import { isSpeculativeRequest } from "@/lib/speculative-request";
import type { LayoutMeta, PageModule } from "./page-module";

export type PageContext = {
  user: AppVariables["user"];
  tabId: string;
  pageInstanceId: string;
  nonce: string;
  cartCount: number;
  collections: ReturnType<typeof getCollections>;
  cartOwner: ReturnType<typeof findUserByTabId>;
};

export function cartOwnerFromContext(c: Context<{ Variables: AppVariables }>) {
  const user = c.get("user");
  const tabId = c.get("tabId");
  return isRegisteredUser(user) ? user : tabId ? findUserByTabId(tabId) : null;
}

export function pageContext(c: {
  get: {
    (k: "user"): AppVariables["user"];
    (k: "tabId"): AppVariables["tabId"];
    (k: "secureHeadersNonce"): AppVariables["secureHeadersNonce"];
  };
}): PageContext {
  const user = c.get("user");
  const tabId = c.get("tabId");
  const cartOwner = isRegisteredUser(user) ? user : tabId ? findUserByTabId(tabId) : null;
  return {
    user: isRegisteredUser(user) ? user : null,
    tabId,
    pageInstanceId: mintPageInstanceId(),
    nonce: c.get("secureHeadersNonce") ?? "",
    cartCount: cartOwner ? getCartCount(cartOwner.id) : 0,
    collections: getCollections(),
    cartOwner,
  };
}

export function collectionNavMeta(
  categorySlug: string,
): Pick<LayoutMeta, "activeCollectionSlug" | "activeCollectionAriaCurrent"> {
  const activeCollectionSlug = collectionSlugForCategorySlug(categorySlug);
  if (!activeCollectionSlug) return {};
  return {
    activeCollectionSlug,
    activeCollectionAriaCurrent: "location" as const,
  };
}

function htmlToChunk(value: ReturnType<typeof import("hono/html").html> | string): string {
  return typeof value === "string" ? value : String(value);
}

/**
 * Stream the document: flush `<head>` (critical CSS + LCP preload) before
 * rendering the route body so the browser can fetch subresources while SSR continues.
 */
export function renderPage<TData>(
  c: Context<{ Variables: AppVariables }>,
  module: PageModule<TData>,
  statusOrFn: 200 | 404 | ((data: TData) => 200 | 404) = 200,
) {
  const ctx = pageContext(c);
  const data = module.loader(c);
  const status = typeof statusOrFn === "function" ? statusOrFn(data) : statusOrFn;
  const meta = module.meta(data);
  const parts = layoutStreamParts({
    ...ctx,
    ...meta,
    canonicalPath: c.req.path,
    // Speculative HTML is not a view. The document records one when it is shown.
    recordViewOnShow: status === 200 && c.req.path !== "/analytics" && isSpeculativeRequest(c),
  });

  // Capture ALS for sync Page() only — never hold it across stream awaits (Bun sticky ALS).
  const perfStore = requestPerf.getStore();

  c.status(status);
  c.header("Content-Type", "text/html; charset=UTF-8");

  return stream(c, async (s) => {
    await s.write(htmlToChunk(parts.head));
    // Yield so Bun can flush the head before sync Page() work blocks the isolate.
    await s.sleep(0);
    await s.write(htmlToChunk(parts.open));

    let bodyHtml: string;
    if (perfStore) {
      bodyHtml = requestPerf.run(perfStore, () => htmlToChunk(module.Page(data)));
    } else {
      bodyHtml = htmlToChunk(module.Page(data));
    }

    await s.write(bodyHtml);
    await s.write(htmlToChunk(parts.close));
  });
}

export function renderNotFound(
  c: Context<{ Variables: AppVariables }>,
  module: PageModule<{ message: string }>,
) {
  return renderPage(c, module, 404);
}

export function defaultNotFoundMeta(message: string): LayoutMeta {
  return {
    title: "Not Found",
    description: metaDescription(
      message === "Product not found"
        ? "The product you requested could not be found on StarMaster."
        : message === "Subcategory not found"
          ? "The subcategory you requested could not be found on StarMaster."
          : message === "Category not found"
            ? "The category you requested could not be found on StarMaster."
            : message === "Collection not found"
              ? "The collection you requested could not be found on StarMaster."
              : `The page you requested could not be found on StarMaster.`,
    ),
  };
}
