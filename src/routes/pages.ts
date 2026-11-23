import type { Context } from "hono";
import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { type LayoutOpts, layout } from "../components/layout/document";
import { getCatalogSnapshot } from "../db/catalog-cache";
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
import { type AppVariables, ensureTabId, isRegisteredUser } from "../lib/auth";
import {
  breadcrumbsForCategory,
  breadcrumbsForCollection,
  breadcrumbsForProduct,
  breadcrumbsForSubcategory,
  collectionSlugForCategorySlug,
} from "../lib/breadcrumbs";
import { metaDescription } from "../lib/html";
import { htmlString } from "../lib/html-string";
import {
  getCachedPage,
  PAGE_NONCE_PLACEHOLDER,
  PAGE_TAB_ID_PLACEHOLDER,
  personalizeCachedPage,
} from "../lib/page-render-cache";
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

export const pages = new Hono<{ Variables: AppVariables }>();

// HTML only mints/reuses tabId (cookie). No guest DB row or session write.
// Personalized (auth/cart/tabId) — never shared-cache HTML.
pages.use("*", async (c, next) => {
  ensureTabId(c);
  c.header("Cache-Control", "private, no-cache");
  await next();
});

function pageContext(c: {
  get: {
    (k: "user"): AppVariables["user"];
    (k: "tabId"): AppVariables["tabId"];
    (k: "secureHeadersNonce"): AppVariables["secureHeadersNonce"];
  };
}) {
  const user = c.get("user");
  const tabId = c.get("tabId");
  // Registered: session user. Guests: existing tabId row only (no create).
  // SSR the badge so it is visible before SSE; connect + mutations still patch.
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

type CatalogLayoutOpts = Omit<
  LayoutOpts,
  "user" | "tabId" | "nonce" | "cartCount" | "collections" | "omitHeader"
>;

/** In-process shell cache for catalog pages; header/nonce/tabId spliced per request. */
function replyCatalogHtml(
  c: Context<{ Variables: AppVariables }>,
  logicalKey: string,
  opts: CatalogLayoutOpts,
  status: ContentfulStatusCode = 200,
) {
  const ctx = pageContext(c);
  const withSidebar = opts.withSidebar !== false;
  const seededAt = getCatalogSnapshot().seededAt;
  const cacheKey = `${seededAt ?? "none"}|${logicalKey}`;

  const cached = getCachedPage(cacheKey, () =>
    htmlString(
      layout({
        ...opts,
        user: null,
        tabId: PAGE_TAB_ID_PLACEHOLDER,
        nonce: PAGE_NONCE_PLACEHOLDER,
        cartCount: 0,
        collections: getCollections(),
        omitHeader: true,
      }),
    ),
  );

  const body = personalizeCachedPage(cached, {
    nonce: ctx.nonce,
    tabId: ctx.tabId,
    user: ctx.user,
    cartCount: ctx.cartCount,
    withSidebar,
  });

  return c.html(body, status);
}

pages.get("/", (c) => {
  if (!isCatalogReady()) {
    return c.html(
      layout({
        ...pageContext(c),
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
  return replyCatalogHtml(c, "home", {
    description: metaDescription(
      `Explore ${productCount.toLocaleString()} products across ${collections.length} collections on StarMaster.`,
    ),
    body: HomePage(collections, productCount),
  });
});

pages.get("/architecture", (c) => {
  return replyCatalogHtml(c, "architecture", {
    title: "Architecture",
    description: metaDescription(
      "How StarMaster is built—server routing, catalog data, and interactive UI patterns.",
    ),
    withSidebar: false,
    body: ArchitecturePage(),
  });
});

pages.get("/order", (c) => {
  const ctx = pageContext(c);
  // SSR lines for tab-backed guests (existing row only); SSE still patches live updates.
  const items = ctx.cartOwner ? getDetailedCart(ctx.cartOwner.id) : [];
  const { cartOwner: _cartOwner, ...layoutCtx } = ctx;

  return c.html(
    layout({
      ...layoutCtx,
      title: "Cart",
      description: metaDescription("Review items in your cart and check out on StarMaster."),
      withSidebar: false,
      liveProfile: "order",
      body: OrderPage(items, ctx.user),
    }),
  );
});

pages.get("/order-history", (c) => {
  const ctx = pageContext(c);
  const rows = ctx.user ? getOrderHistory(ctx.user.id) : [];
  return c.html(
    layout({
      ...ctx,
      title: "Orders",
      description: metaDescription("View your past orders and purchase history on StarMaster."),
      withSidebar: false,
      liveProfile: "history",
      body: OrderHistoryPage(ctx.user, rows),
    }),
  );
});

pages.get("/products/:category/:subcategory/:product", (c) => {
  const category = decodeURIComponent(c.req.param("category"));
  const subcategory = decodeURIComponent(c.req.param("subcategory"));
  const productSlug = decodeURIComponent(c.req.param("product"));
  const product = getProductDetails(productSlug);

  if (!product) {
    return replyCatalogHtml(
      c,
      `product-404:${productSlug}`,
      {
        title: "Not Found",
        description: metaDescription("The product you requested could not be found on StarMaster."),
        body: NotFoundPage("Product not found"),
      },
      404,
    );
  }

  const related = getRelatedProducts(subcategory, product.slug);
  const activeCollectionSlug = collectionSlugForCategorySlug(category);

  return replyCatalogHtml(c, `product:${product.slug}`, {
    title: product.name,
    description: metaDescription(`${product.name}. ${product.description}`),
    liveProfile: "product",
    breadcrumbs: breadcrumbsForProduct(category, subcategory, product),
    ...(activeCollectionSlug
      ? {
          activeCollectionSlug,
          activeCollectionAriaCurrent: "location" as const,
        }
      : {}),
    body: ProductPage(category, subcategory, product, related),
  });
});

pages.get("/products/:category/:subcategory", (c) => {
  const category = decodeURIComponent(c.req.param("category"));
  const subcategorySlug = decodeURIComponent(c.req.param("subcategory"));
  const details = getSubcategoryDetails(subcategorySlug);

  if (!details) {
    return replyCatalogHtml(
      c,
      `subcategory-404:${category}:${subcategorySlug}`,
      {
        title: "Not Found",
        description: metaDescription(
          "The subcategory you requested could not be found on StarMaster.",
        ),
        body: NotFoundPage("Subcategory not found"),
      },
      404,
    );
  }

  const activeCollectionSlug = collectionSlugForCategorySlug(category);

  return replyCatalogHtml(c, `subcategory:${category}:${subcategorySlug}`, {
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
  });
});

pages.get("/products/:category", (c) => {
  const categorySlug = decodeURIComponent(c.req.param("category"));
  const details = getCategoryDetails(categorySlug);

  if (!details) {
    return replyCatalogHtml(
      c,
      `category-404:${categorySlug}`,
      {
        title: "Not Found",
        description: metaDescription(
          "The category you requested could not be found on StarMaster.",
        ),
        body: NotFoundPage("Category not found"),
      },
      404,
    );
  }

  const activeCollectionSlug = collectionSlugForCategorySlug(categorySlug);

  return replyCatalogHtml(c, `category:${categorySlug}`, {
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
  });
});

pages.get("/:collection", (c) => {
  const slug = decodeURIComponent(c.req.param("collection"));

  // Bare segments with no GET handler elsewhere; deeper routes live on api.
  if (slug === "api" || slug === "img" || slug === "auth") {
    return c.notFound();
  }

  const details = getCollectionDetails(slug);
  if (!details) {
    return replyCatalogHtml(
      c,
      `collection-404:${slug}`,
      {
        title: "Not Found",
        description: metaDescription(
          "The collection you requested could not be found on StarMaster.",
        ),
        body: NotFoundPage("Collection not found"),
      },
      404,
    );
  }

  return replyCatalogHtml(c, `collection:${slug}`, {
    title: details.collection.name,
    description: metaDescription(
      `Shop the ${details.collection.name} collection—${details.categories.length} categories on StarMaster.`,
    ),
    breadcrumbs: breadcrumbsForCollection(details.collection),
    activeCollectionSlug: details.collection.slug,
    activeCollectionAriaCurrent: "page",
    body: CollectionPage(details.collection, details.categories),
  });
});
