import type { Context } from "hono";
import { layout } from "../components/layout/document";
import { isCatalogReady } from "../db/client";
import {
  findUserByTabId,
  getCartCount,
  getCategoryDetails,
  getCollectionDetails,
  getCollections,
  getDetailedCart,
  getHomeCatalog,
  getOrderHistory,
  getProductDetails,
  getRelatedProducts,
  getSubcategoryDetails,
} from "../db/queries";
import { ArchitecturePage } from "../pages/architecture";
import { CategoryPage } from "../pages/category";
import { CollectionPage } from "../pages/collection";
import { HomePage } from "../pages/home";
import { NotFoundPage } from "../pages/not-found";
import { OrderPage } from "../pages/order";
import { OrderHistoryPage } from "../pages/order-history";
import { ProductPage } from "../pages/product";
import { SeedingPage } from "../pages/seeding";
import { SubcategoryPage } from "../pages/subcategory";
import { type AppVariables, isRegisteredUser } from "./auth";
import {
  breadcrumbsForCategory,
  breadcrumbsForCollection,
  breadcrumbsForProduct,
  breadcrumbsForSubcategory,
  collectionSlugForCategorySlug,
} from "./breadcrumbs";
import { htmlRouteMorphShell } from "./datastar";
import { metaDescription } from "./html";
import { isReservedTopLevelSlug, safeNavigatePath } from "./validate";

export type RenderPageResult = {
  status: number;
  /** Full document for `c.html` (includes doctype). */
  document: string;
  /** `#starmaster-app` outer HTML for SSE route morph. */
  shell: string;
};

function htmlString(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(htmlString).join("");
  if (node == null || typeof node === "boolean") return "";
  return String(node);
}

export function pageContext(c: Context<{ Variables: AppVariables }>) {
  const user = c.get("user");
  const tabId = c.get("tabId");
  const cartOwner = isRegisteredUser(user) ? user : tabId ? findUserByTabId(tabId) : null;
  return {
    user: isRegisteredUser(user) ? user : null,
    tabId,
    nonce: c.get("secureHeadersNonce") ?? "",
    cartCount: cartOwner ? getCartCount(cartOwner.id) : 0,
    collections: getCollections(),
    cartOwner,
  };
}

function finish(layoutNode: ReturnType<typeof layout>, status = 200): RenderPageResult {
  const document = htmlString(layoutNode);
  return { status, document, shell: htmlRouteMorphShell(document) };
}

/**
 * Render the same HTML as `pages.ts` for a pathname. Returns null when the path is not routable.
 */
export function renderPage(
  c: Context<{ Variables: AppVariables }>,
  pathname: string,
): RenderPageResult | null {
  const path = safeNavigatePath(pathname.split("?")[0] ?? "/");
  if (!path) return null;

  const ctx = pageContext(c);

  if (path === "/") {
    if (!isCatalogReady()) {
      return finish(
        layout({
          ...ctx,
          title: "Initializing",
          description: metaDescription(
            "StarMaster is loading the product catalog. Please wait a moment.",
          ),
          withSidebar: false,
          body: SeedingPage(),
        }),
      );
    }
    const { collections, productCount } = getHomeCatalog();
    return finish(
      layout({
        ...ctx,
        description: metaDescription(
          `Explore ${productCount.toLocaleString()} products across ${collections.length} collections on StarMaster.`,
        ),
        body: HomePage(collections, productCount),
      }),
    );
  }

  if (path === "/architecture") {
    return finish(
      layout({
        ...ctx,
        title: "Architecture",
        description: metaDescription(
          "How StarMaster is built—server routing, catalog data, and interactive UI patterns.",
        ),
        withSidebar: false,
        body: ArchitecturePage(),
      }),
    );
  }

  if (path === "/order") {
    const items = ctx.cartOwner ? getDetailedCart(ctx.cartOwner.id) : [];
    const { cartOwner: _cartOwner, ...layoutCtx } = ctx;
    return finish(
      layout({
        ...layoutCtx,
        title: "Order",
        description: metaDescription(
          "Review items in your cart and place your order on StarMaster.",
        ),
        withSidebar: false,
        body: OrderPage(items, ctx.user),
      }),
    );
  }

  if (path === "/order-history") {
    const rows = ctx.user ? getOrderHistory(ctx.user.id) : [];
    return finish(
      layout({
        ...ctx,
        title: "Order History",
        description: metaDescription("View your past orders and purchase history on StarMaster."),
        withSidebar: false,
        body: OrderHistoryPage(ctx.user, rows),
      }),
    );
  }

  const productMatch = /^\/products\/([^/]+)\/([^/]+)\/([^/]+)\/?$/.exec(path);
  if (productMatch?.[1] && productMatch[2] && productMatch[3]) {
    const category = decodeURIComponent(productMatch[1]);
    const subcategory = decodeURIComponent(productMatch[2]);
    const productSlug = decodeURIComponent(productMatch[3]);
    const product = getProductDetails(productSlug);

    if (!product) {
      return finish(
        layout({
          ...pageContext(c),
          title: "Not Found",
          description: metaDescription(
            "The product you requested could not be found on StarMaster.",
          ),
          body: NotFoundPage("Product not found"),
        }),
        404,
      );
    }

    const related = getRelatedProducts(subcategory, product.slug);
    const activeCollectionSlug = collectionSlugForCategorySlug(category);

    return finish(
      layout({
        ...pageContext(c),
        title: product.name,
        description: metaDescription(`${product.name}. ${product.description}`),
        breadcrumbs: breadcrumbsForProduct(category, subcategory, product),
        ...(activeCollectionSlug
          ? {
              activeCollectionSlug,
              activeCollectionAriaCurrent: "location" as const,
            }
          : {}),
        body: ProductPage(category, subcategory, product, related),
      }),
    );
  }

  const subcategoryMatch = /^\/products\/([^/]+)\/([^/]+)\/?$/.exec(path);
  if (subcategoryMatch?.[1] && subcategoryMatch[2]) {
    const category = decodeURIComponent(subcategoryMatch[1]);
    const subcategorySlug = decodeURIComponent(subcategoryMatch[2]);
    const details = getSubcategoryDetails(subcategorySlug);

    if (!details) {
      return finish(
        layout({
          ...pageContext(c),
          title: "Not Found",
          description: metaDescription(
            "The subcategory you requested could not be found on StarMaster.",
          ),
          body: NotFoundPage("Subcategory not found"),
        }),
        404,
      );
    }

    const activeCollectionSlug = collectionSlugForCategorySlug(category);

    return finish(
      layout({
        ...pageContext(c),
        title: details.subcategory.name,
        description: metaDescription(
          `Browse ${details.subcategory.product_count.toLocaleString()} products in ${details.subcategory.name} on StarMaster.`,
        ),
        breadcrumbs: breadcrumbsForSubcategory(category, details.subcategory),
        ...(activeCollectionSlug
          ? {
              activeCollectionSlug,
              activeCollectionAriaCurrent: "location" as const,
            }
          : {}),
        body: SubcategoryPage(category, details.subcategory, details.products),
      }),
    );
  }

  const categoryMatch = /^\/products\/([^/]+)\/?$/.exec(path);
  if (categoryMatch?.[1]) {
    const categorySlug = decodeURIComponent(categoryMatch[1]);
    const details = getCategoryDetails(categorySlug);

    if (!details) {
      return finish(
        layout({
          ...pageContext(c),
          title: "Not Found",
          description: metaDescription(
            "The category you requested could not be found on StarMaster.",
          ),
          body: NotFoundPage("Category not found"),
        }),
        404,
      );
    }

    const activeCollectionSlug = collectionSlugForCategorySlug(categorySlug);

    return finish(
      layout({
        ...pageContext(c),
        title: details.category.name,
        description: metaDescription(
          `Browse ${details.category.product_count.toLocaleString()} products in ${details.category.name} on StarMaster.`,
        ),
        breadcrumbs: breadcrumbsForCategory(details.category),
        ...(activeCollectionSlug
          ? {
              activeCollectionSlug,
              activeCollectionAriaCurrent: "location" as const,
            }
          : {}),
        body: CategoryPage(details.category, details.subcollections),
      }),
    );
  }

  const collectionMatch = /^\/([^/]+)\/?$/.exec(path);
  if (collectionMatch?.[1]) {
    const slug = decodeURIComponent(collectionMatch[1]);
    if (isReservedTopLevelSlug(slug)) return null;

    const details = getCollectionDetails(slug);
    if (!details) {
      return finish(
        layout({
          ...pageContext(c),
          title: "Not Found",
          description: metaDescription(
            "The collection you requested could not be found on StarMaster.",
          ),
          body: NotFoundPage("Collection not found"),
        }),
        404,
      );
    }

    return finish(
      layout({
        ...pageContext(c),
        title: details.collection.name,
        description: metaDescription(
          `Shop the ${details.collection.name} collection—${details.categories.length} categories on StarMaster.`,
        ),
        breadcrumbs: breadcrumbsForCollection(details.collection),
        activeCollectionSlug: details.collection.slug,
        activeCollectionAriaCurrent: "page",
        body: CollectionPage(details.collection, details.categories),
      }),
    );
  }

  return null;
}
