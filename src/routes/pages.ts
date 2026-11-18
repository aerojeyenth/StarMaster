import { Hono } from "hono";
import {
  ensureTabId,
  isRegisteredUser,
  type AppVariables,
} from "../lib/auth";
import { isCatalogReady } from "../db/client";
import {
  getCartCount,
  getCollectionDetails,
  getCollections,
  getCategoryDetails,
  getDetailedCart,
  getHomeCatalog,
  getOrderHistory,
  getProductDetails,
  getRelatedProducts,
  getSubcategoryDetails,
} from "../db/queries";
import { layout } from "../views/layout";
import {
  categoryView,
  collectionView,
  homeView,
  notFoundView,
  productDetailView,
  seedingView,
  subcategoryView,
} from "../views/catalog";
import { orderHistoryPage, orderPage } from "../views/cart-orders";

export const pages = new Hono<{ Variables: AppVariables }>();

// HTML only mints/reuses tabId (cookie). No guest DB row or session write.
pages.use("*", async (c, next) => {
  ensureTabId(c);
  await next();
});

function pageContext(c: {
  get: {
    (k: "user"): AppVariables["user"];
    (k: "tabId"): AppVariables["tabId"];
  };
}) {
  const user = c.get("user");
  // Guests are tabId-keyed; badge is filled by SSE. Only registered SSR count.
  return {
    user: isRegisteredUser(user) ? user : null,
    tabId: c.get("tabId"),
    cartCount: isRegisteredUser(user) ? getCartCount(user.id) : 0,
    collections: getCollections(),
  };
}

pages.get("/", (c) => {
  if (!isCatalogReady()) {
    return c.html(
      layout({
        ...pageContext(c),
        title: "Initializing",
        withSidebar: false,
        body: seedingView(),
      }),
    );
  }

  const { collections, productCount } = getHomeCatalog();
  return c.html(
    layout({
      ...pageContext(c),
      body: homeView(collections, productCount),
    }),
  );
});

pages.get("/order", (c) => {
  const ctx = pageContext(c);
  // Guests: empty SSR shell; order-cart SSE hydrates from tabId-backed guest.
  const items =
    ctx.user ? getDetailedCart(ctx.user.id) : [];

  return c.html(
    layout({
      ...ctx,
      title: "Order",
      withSidebar: false,
      body: orderPage(items, ctx.user),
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
      body: orderHistoryPage(ctx.user, rows),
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
        body: notFoundView("Product not found"),
      }),
      404,
    );
  }

  const related = getRelatedProducts(subcategory, product.slug);

  return c.html(
    layout({
      ...pageContext(c),
      title: product.name,
      body: productDetailView(category, subcategory, product, related),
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
        body: notFoundView("Subcategory not found"),
      }),
      404,
    );
  }

  return c.html(
    layout({
      ...pageContext(c),
      title: details.subcategory.name,
      body: subcategoryView(category, details.subcategory, details.products),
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
        body: notFoundView("Category not found"),
      }),
      404,
    );
  }

  return c.html(
    layout({
      ...pageContext(c),
      title: details.category.name,
      body: categoryView(details.category, details.subcollections),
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
    slug === "styles.css" ||
    slug === "datastar.js" ||
    slug === "theme.js" ||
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
        body: notFoundView("Collection not found"),
      }),
      404,
    );
  }

  return c.html(
    layout({
      ...pageContext(c),
      title: details.collection.name,
      body: collectionView(details.collection, details.categories),
    }),
  );
});
