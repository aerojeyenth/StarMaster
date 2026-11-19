import { Hono } from "hono";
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
import { type AppVariables, ensureTabId, isRegisteredUser } from "../lib/auth";
import {
  breadcrumbsForCategory,
  breadcrumbsForCollection,
  breadcrumbsForProduct,
  breadcrumbsForSubcategory,
  collectionSlugForCategorySlug,
} from "../lib/breadcrumbs";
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

pages.get("/", (c) => {
  if (!isCatalogReady()) {
    return c.html(
      layout({
        ...pageContext(c),
        title: "Initializing",
        withSidebar: false,
        body: SeedingPage(),
      }),
    );
  }

  const { collections, productCount } = getHomeCatalog();
  return c.html(
    layout({
      ...pageContext(c),
      body: HomePage(collections, productCount),
    }),
  );
});

pages.get("/architecture", (c) => {
  return c.html(
    layout({
      ...pageContext(c),
      title: "Architecture",
      withSidebar: false,
      body: ArchitecturePage(),
    }),
  );
});

pages.get("/order", (c) => {
  const ctx = pageContext(c);
  // SSR lines for tab-backed guests (existing row only); SSE still patches live updates.
  const items = ctx.cartOwner ? getDetailedCart(ctx.cartOwner.id) : [];
  const { cartOwner: _cartOwner, ...layoutCtx } = ctx;

  return c.html(
    layout({
      ...layoutCtx,
      title: "Order",
      withSidebar: false,
      cartSseChannel: "order-cart",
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
      title: "Order History",
      withSidebar: false,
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
    return c.html(
      layout({
        ...pageContext(c),
        title: "Not Found",
        body: NotFoundPage("Product not found"),
      }),
      404,
    );
  }

  const related = getRelatedProducts(subcategory, product.slug);
  const activeCollectionSlug = collectionSlugForCategorySlug(category);

  return c.html(
    layout({
      ...pageContext(c),
      title: product.name,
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
});

pages.get("/products/:category/:subcategory", (c) => {
  const category = decodeURIComponent(c.req.param("category"));
  const subcategorySlug = decodeURIComponent(c.req.param("subcategory"));
  const details = getSubcategoryDetails(subcategorySlug);

  if (!details) {
    return c.html(
      layout({
        ...pageContext(c),
        title: "Not Found",
        body: NotFoundPage("Subcategory not found"),
      }),
      404,
    );
  }

  const activeCollectionSlug = collectionSlugForCategorySlug(category);

  return c.html(
    layout({
      ...pageContext(c),
      title: details.subcategory.name,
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
});

pages.get("/products/:category", (c) => {
  const categorySlug = decodeURIComponent(c.req.param("category"));
  const details = getCategoryDetails(categorySlug);

  if (!details) {
    return c.html(
      layout({
        ...pageContext(c),
        title: "Not Found",
        body: NotFoundPage("Category not found"),
      }),
      404,
    );
  }

  const activeCollectionSlug = collectionSlugForCategorySlug(categorySlug);

  return c.html(
    layout({
      ...pageContext(c),
      title: details.category.name,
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
});

pages.get("/:collection", (c) => {
  const slug = decodeURIComponent(c.req.param("collection"));

  // Reserve non-collection paths that might collide.
  if (
    slug === "api" ||
    slug === "img" ||
    slug === "auth" ||
    slug === "architecture" ||
    slug === "styles.css" ||
    slug === "datastar.js" ||
    slug === "theme.js" ||
    slug === "popover.min.js" ||
    slug === "placeholder.svg" ||
    slug === "healthz"
  ) {
    return c.notFound();
  }

  const details = getCollectionDetails(slug);
  if (!details) {
    return c.html(
      layout({
        ...pageContext(c),
        title: "Not Found",
        body: NotFoundPage("Collection not found"),
      }),
      404,
    );
  }

  return c.html(
    layout({
      ...pageContext(c),
      title: details.collection.name,
      breadcrumbs: breadcrumbsForCollection(details.collection),
      activeCollectionSlug: details.collection.slug,
      activeCollectionAriaCurrent: "page",
      body: CollectionPage(details.collection, details.categories),
    }),
  );
});
