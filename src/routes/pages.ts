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
  getProductDetails,
  getRelatedProducts,
  getSubcategoryDetails,
} from "../db/queries";
import { touchPresence } from "../lib/analytics";
import { snapshotDashboardForSsr } from "../lib/analytics-stream";
import { type AppVariables, ensureTabId, isRegisteredUser, mintPageInstanceId } from "../lib/auth";
import {
  breadcrumbsForCategory,
  breadcrumbsForCollection,
  breadcrumbsForProduct,
  breadcrumbsForSubcategory,
  collectionSlugForCategorySlug,
} from "../lib/breadcrumbs";
import { metaDescription } from "../lib/html";
import { loadOrderHistoryView } from "../lib/order-history-paging";
import { AnalyticsPage } from "../pages/analytics";
import { ArchitecturePage } from "../pages/architecture";
import { CategoryPage } from "../pages/category";
import { CollectionPage } from "../pages/collection";
import { HomePage } from "../pages/home";
import { NotFoundPage } from "../pages/not-found";
import { OrderPage } from "../pages/order";
import { OrderHistoryPage, orderHistoryNeedsDatastarIntl } from "../pages/order-history";
import { ProductPage } from "../pages/product";
import { SeedingPage } from "../pages/seeding";
import { SubcategoryPage } from "../pages/subcategory";

export const pages = new Hono<{ Variables: AppVariables }>();

// HTML only mints/reuses tabId (cookie). No guest DB row or session write.
// Personalized (auth/cart/tabId) — never shared-cache HTML.
pages.use("*", async (c, next) => {
  ensureTabId(c);
  touchPresence(c.get("tabId"));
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
    pageInstanceId: mintPageInstanceId(),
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
        description: metaDescription(
          "StarMaster is loading the product catalog. Please wait a moment.",
        ),
        withSidebar: false,
        logoOnlyHeader: true,
        liveSubscribe: false,
        body: SeedingPage(),
      }),
    );
  }

  const { collections, productCount } = getHomeCatalog();
  return c.html(
    layout({
      ...pageContext(c),
      description: metaDescription(
        `Explore ${productCount.toLocaleString()} products across ${collections.length} collections on StarMaster.`,
      ),
      body: HomePage(collections, productCount),
    }),
  );
});

pages.get("/architecture", (c) => {
  return c.html(
    layout({
      ...pageContext(c),
      title: "Architecture",
      description: metaDescription(
        "Hypermedia architecture for React devs—Hono SSR, Datastar, and SSE instead of a client SPA.",
      ),
      withSidebar: false,
      logoOnlyHeader: true,
      liveSubscribe: false,
      highlightJs: true,
      body: ArchitecturePage(),
    }),
  );
});

pages.get("/analytics", (c) => {
  const ctx = pageContext(c);
  const dashboardInitial = snapshotDashboardForSsr();
  return c.html(
    layout({
      ...ctx,
      title: "Analytics",
      description: metaDescription(
        "Live server analytics—viewers, page views, performance, and SSE-powered charts.",
      ),
      withSidebar: false,
      logoOnlyHeader: true,
      liveSubscribe: false,
      body: AnalyticsPage(ctx.nonce, dashboardInitial),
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
  const view =
    ctx.user && isRegisteredUser(ctx.user)
      ? loadOrderHistoryView(ctx.user.id, {
          pageQuery: c.req.query("page"),
          sizeQuery: c.req.query("size"),
        })
      : null;
  return c.html(
    layout({
      ...ctx,
      title: "Orders",
      description: metaDescription("View your past orders and purchase history on StarMaster."),
      withSidebar: false,
      liveProfile: "history",
      datastarIntl: orderHistoryNeedsDatastarIntl(ctx.user),
      body: OrderHistoryPage(ctx.user, view),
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
        description: metaDescription("The product you requested could not be found on StarMaster."),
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
        description: metaDescription(
          "The subcategory you requested could not be found on StarMaster.",
        ),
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
});

pages.get("/products/:category", (c) => {
  const categorySlug = decodeURIComponent(c.req.param("category"));
  const details = getCategoryDetails(categorySlug);

  if (!details) {
    return c.html(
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

  return c.html(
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
});

pages.get("/:collection", (c) => {
  const slug = decodeURIComponent(c.req.param("collection"));

  // Bare segments with no GET handler elsewhere; deeper routes live on api.
  if (slug === "api" || slug === "img" || slug === "auth") {
    return c.notFound();
  }

  const details = getCollectionDetails(slug);
  if (!details) {
    return c.html(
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

  return c.html(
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
});
