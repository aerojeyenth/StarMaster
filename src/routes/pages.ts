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
import { layout } from "../components/layout/document";
import { HomePage } from "../pages/home";
import { CollectionPage } from "../pages/collection";
import { CategoryPage } from "../pages/category";
import { SubcategoryPage } from "../pages/subcategory";
import { ProductPage } from "../pages/product";
import { NotFoundPage } from "../pages/not-found";
import { SeedingPage } from "../pages/seeding";
import { OrderPage } from "../pages/order";
import { OrderHistoryPage } from "../pages/order-history";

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
  // Guests are tabId-keyed; badge is filled by SSE. Only registered SSR count.
  return {
    user: isRegisteredUser(user) ? user : null,
    tabId: c.get("tabId"),
    nonce: c.get("secureHeadersNonce") ?? "",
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

  return c.html(
    layout({
      ...pageContext(c),
      title: product.name,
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

  return c.html(
    layout({
      ...pageContext(c),
      title: details.subcategory.name,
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

  return c.html(
    layout({
      ...pageContext(c),
      title: details.category.name,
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
      body: CollectionPage(details.collection, details.categories),
    }),
  );
});
