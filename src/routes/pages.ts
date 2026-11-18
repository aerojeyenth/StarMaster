import { Hono } from "hono";
import {
  ensureGuestSession,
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

// Create the guest + session cookie on the HTML response so cart SSE
// already has a session when data-init runs (no separate ensure race).
pages.use("*", async (c, next) => {
  if (!c.get("user")) {
    await ensureGuestSession(c);
  }
  await next();
});

function pageContext(c: { get: (k: "user") => AppVariables["user"] }) {
  const user = c.get("user");
  return {
    user,
    cartCount: user ? getCartCount(user.id) : 0,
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
  const user = c.get("user");

  return c.html(
    layout({
      ...pageContext(c),
      title: "Order",
      withSidebar: false,
      body: orderPage(user ? getDetailedCart(user.id) : [], user),
    }),
  );
});

pages.get("/order-history", (c) => {
  const user = c.get("user");
  const rows =
    isRegisteredUser(user) ? getOrderHistory(user.id) : [];
  return c.html(
    layout({
      ...pageContext(c),
      title: "Order History",
      withSidebar: false,
      body: orderHistoryPage(user, rows),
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
