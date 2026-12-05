import type { Context } from "hono";
import { layout } from "@/components/layout/document";
import type { SidebarActiveCollection } from "@/components/layout/sidebar";
import { findUserByTabId, getCartCount, getCollections } from "@/db/queries";
import { type AppVariables, isRegisteredUser, mintPageInstanceId } from "@/lib/auth";
import { collectionSlugForCategorySlug } from "@/lib/breadcrumbs";
import { metaDescription } from "@/lib/html";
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

export function renderPage<TData>(
  c: Context<{ Variables: AppVariables }>,
  module: PageModule<TData>,
  statusOrFn: 200 | 404 | ((data: TData) => 200 | 404) = 200,
) {
  const data = module.loader(c);
  const status = typeof statusOrFn === "function" ? statusOrFn(data) : statusOrFn;
  const meta = module.meta(data);
  const body = module.Page(data);
  return c.html(
    layout({
      ...pageContext(c),
      ...meta,
      canonicalPath: c.req.path,
      body,
    }),
    status,
  );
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
