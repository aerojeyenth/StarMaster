import type { Context } from "hono";
import { raw } from "hono/html";
import { OrderCartRegionString } from "../components/cart/order-cart-region";
import { type LayoutOpts, layoutDocumentTitle, PageShell } from "../components/layout/document";
import { Header } from "../components/layout/header";
import { isCatalogReady } from "../db/client";
import {
  getCategoryDetails,
  getCollectionDetails,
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
import type { AppVariables } from "./auth";
import {
  breadcrumbsForCategory,
  breadcrumbsForCollection,
  breadcrumbsForProduct,
  breadcrumbsForSubcategory,
  collectionSlugForCategorySlug,
} from "./breadcrumbs";
import type { PatchFragment } from "./datastar";
import { metaDescription } from "./html";
import { htmlToString } from "./html-string";
import { type PageContext, pageContext } from "./page-context";

export function starNavigateAttr() {
  return raw(`data-star-navigate="true"`);
}

const RESERVED_COLLECTION_SLUGS = new Set([
  "api",
  "img",
  "auth",
  "architecture",
  "styles.css",
  "datastar.js",
  "datastar-persist-scroll.js",
  "datastar-star-navigate.js",
  "theme.js",
  "popover.min.js",
  "placeholder.svg",
  "healthz",
]);

export function isValidStarNavigatePath(pathname: string): boolean {
  if (!pathname.startsWith("/") || pathname.startsWith("//")) return false;
  if (pathname.includes("\\")) return false;
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/img/")
  ) {
    return false;
  }
  return true;
}

export type LayoutResolveResult =
  | { ok: true; opts: LayoutOpts; status: number }
  | { ok: false; status: number };

export function layoutOptsForPath(
  c: Context<{ Variables: AppVariables }>,
  pathWithQuery: string,
): LayoutResolveResult {
  const qIndex = pathWithQuery.indexOf("?");
  const pathname = qIndex === -1 ? pathWithQuery : pathWithQuery.slice(0, qIndex);

  if (!isValidStarNavigatePath(pathname)) {
    return { ok: false, status: 400 };
  }

  const ctx = pageContext(c);

  if (pathname === "/") {
    if (!isCatalogReady()) {
      return {
        ok: true,
        status: 200,
        opts: {
          ...ctx,
          title: "Initializing",
          description: metaDescription(
            "StarMaster is loading the product catalog. Please wait a moment.",
          ),
          withSidebar: false,
          body: SeedingPage(),
        },
      };
    }
    const { collections, productCount } = getHomeCatalog();
    return {
      ok: true,
      status: 200,
      opts: {
        ...ctx,
        description: metaDescription(
          `Explore ${productCount.toLocaleString()} products across ${collections.length} collections on StarMaster.`,
        ),
        body: HomePage(collections, productCount),
      },
    };
  }

  if (pathname === "/architecture") {
    return {
      ok: true,
      status: 200,
      opts: {
        ...ctx,
        title: "Architecture",
        description: metaDescription(
          "How StarMaster is built—server routing, catalog data, and interactive UI patterns.",
        ),
        withSidebar: false,
        body: ArchitecturePage(),
      },
    };
  }

  if (pathname === "/order") {
    const items = ctx.cartOwner ? getDetailedCart(ctx.cartOwner.id) : [];
    const { cartOwner: _cartOwner, ...layoutCtx } = ctx;
    return {
      ok: true,
      status: 200,
      opts: {
        ...layoutCtx,
        title: "Cart",
        description: metaDescription("Review items in your cart and check out on StarMaster."),
        withSidebar: false,
        liveSseChannel: "order-cart",
        body: OrderPage(items, ctx.user),
      },
    };
  }

  if (pathname === "/order-history") {
    const rows = ctx.user ? getOrderHistory(ctx.user.id) : [];
    return {
      ok: true,
      status: 200,
      opts: {
        ...ctx,
        title: "Orders",
        description: metaDescription("View your past orders and purchase history on StarMaster."),
        withSidebar: false,
        body: OrderHistoryPage(ctx.user, rows),
      },
    };
  }

  const productMatch = /^\/products\/([^/]+)\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
  if (productMatch) {
    const category = decodeURIComponent(productMatch[1]);
    const subcategory = decodeURIComponent(productMatch[2]);
    const productSlug = decodeURIComponent(productMatch[3]);
    const product = getProductDetails(productSlug);
    if (!product) {
      return {
        ok: true,
        status: 404,
        opts: {
          ...ctx,
          title: "Not Found",
          description: metaDescription(
            "The product you requested could not be found on StarMaster.",
          ),
          body: NotFoundPage("Product not found"),
        },
      };
    }
    const related = getRelatedProducts(subcategory, product.slug);
    const activeCollectionSlug = collectionSlugForCategorySlug(category);
    return {
      ok: true,
      status: 200,
      opts: {
        ...ctx,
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
      },
    };
  }

  const subcategoryMatch = /^\/products\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
  if (subcategoryMatch) {
    const category = decodeURIComponent(subcategoryMatch[1]);
    const subcategorySlug = decodeURIComponent(subcategoryMatch[2]);
    const details = getSubcategoryDetails(subcategorySlug);
    if (!details) {
      return {
        ok: true,
        status: 404,
        opts: {
          ...ctx,
          title: "Not Found",
          description: metaDescription(
            "The subcategory you requested could not be found on StarMaster.",
          ),
          body: NotFoundPage("Subcategory not found"),
        },
      };
    }
    const activeCollectionSlug = collectionSlugForCategorySlug(category);
    return {
      ok: true,
      status: 200,
      opts: {
        ...ctx,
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
      },
    };
  }

  const categoryMatch = /^\/products\/([^/]+)\/?$/.exec(pathname);
  if (categoryMatch) {
    const categorySlug = decodeURIComponent(categoryMatch[1]);
    const details = getCategoryDetails(categorySlug);
    if (!details) {
      return {
        ok: true,
        status: 404,
        opts: {
          ...ctx,
          title: "Not Found",
          description: metaDescription(
            "The category you requested could not be found on StarMaster.",
          ),
          body: NotFoundPage("Category not found"),
        },
      };
    }
    const activeCollectionSlug = collectionSlugForCategorySlug(categorySlug);
    return {
      ok: true,
      status: 200,
      opts: {
        ...ctx,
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
      },
    };
  }

  const collectionSlug = decodeURIComponent(pathname.slice(1));
  if (!collectionSlug || collectionSlug.includes("/")) {
    return { ok: false, status: 404 };
  }

  if (RESERVED_COLLECTION_SLUGS.has(collectionSlug)) {
    return { ok: false, status: 404 };
  }

  const details = getCollectionDetails(collectionSlug);
  if (!details) {
    return {
      ok: true,
      status: 404,
      opts: {
        ...ctx,
        title: "Not Found",
        description: metaDescription(
          "The collection you requested could not be found on StarMaster.",
        ),
        body: NotFoundPage("Collection not found"),
      },
    };
  }

  return {
    ok: true,
    status: 200,
    opts: {
      ...ctx,
      title: details.collection.name,
      description: metaDescription(
        `Shop the ${details.collection.name} collection—${details.categories.length} categories on StarMaster.`,
      ),
      breadcrumbs: breadcrumbsForCollection(details.collection),
      activeCollectionSlug: details.collection.slug,
      activeCollectionAriaCurrent: "page",
      body: CollectionPage(details.collection, details.categories),
    },
  };
}

export function starNavigationSignals(opts: LayoutOpts, pathname: string): Record<string, unknown> {
  return {
    starPath: pathname,
    pageTitle: layoutDocumentTitle(opts),
    liveSseChannel: opts.liveSseChannel ?? "",
  };
}

export function starNavigationPatches(
  opts: LayoutOpts,
  cartOwner: PageContext["cartOwner"],
): PatchFragment[] {
  const withSidebar = opts.withSidebar !== false;
  const pageShell = htmlToString(
    PageShell({
      collections: opts.collections,
      body: opts.body,
      breadcrumbs: opts.breadcrumbs,
      withSidebar: opts.withSidebar,
      activeCollectionSlug: opts.activeCollectionSlug,
      activeCollectionAriaCurrent: opts.activeCollectionAriaCurrent,
      nonce: opts.nonce,
      includeSidebarScrollRestore: false,
    }),
  );

  const header = htmlToString(Header(opts.user, opts.cartCount, withSidebar));

  const patches: PatchFragment[] = [
    {
      channel: "nav",
      selector: "#page-shell",
      mode: "outer",
      html: pageShell,
    },
    {
      channel: "nav",
      selector: "#site-header",
      mode: "outer",
      html: header,
    },
  ];

  if (opts.liveSseChannel === "order-cart") {
    const items = cartOwner ? getDetailedCart(cartOwner.id) : [];
    patches.push({
      channel: "order-cart",
      html: htmlToString(OrderCartRegionString(items, opts.user)),
    });
  }

  return patches;
}
