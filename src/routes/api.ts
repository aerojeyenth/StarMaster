import { Hono, type Context } from "hono";
import type { AppVariables } from "../lib/auth";
import {
  authenticateUser,
  createUserSession,
  destroySession,
  parseAnonCart,
  registerUser,
  setClearAnonCartFlag,
  setSessionCookie,
} from "../lib/auth";
import { openUserSse, pushToUser, writePatch } from "../lib/datastar";
import { PLACEHOLDER_SVG, serveOptimizedImage } from "../lib/images";
import {
  addToCart,
  getCartCount,
  getDetailedCart,
  getProductsBySlugs,
  mergeAnonCart,
  placeOrder,
  removeFromCart,
  searchProducts,
  type CartLine,
} from "../db/queries";
import {
  addToCartMsgHtml,
  cartBadgeHtml,
  emptySearchResultsHtml,
  orderCartRegionString,
  searchResultsHtml,
} from "../views/cart-orders";

export const api = new Hono<{ Variables: AppVariables }>();

function htmlString(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(htmlString).join("");
  if (node == null || typeof node === "boolean") return "";
  return String(node);
}

api.get("/healthz", (c) => c.text("ok"));

api.get("/placeholder.svg", (c) =>
  c.body(PLACEHOLDER_SVG, 200, {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": "public, max-age=86400",
  }),
);

api.get("/img/:key", async (c) => {
  return serveOptimizedImage(
    c.req.param("key"),
    c.req.query("w"),
    c.req.query("q"),
  );
});

api.get("/api/search", async (c) => {
  const q = (c.req.query("q") ?? "").trim();

  if (!q) {
    return c.body(emptySearchResultsHtml(), 200, {
      "Content-Type": "text/html; charset=utf-8",
      "datastar-selector": "#search-dropdown-results",
    });
  }

  const results = searchProducts(q).map((p) => ({
    ...p,
    href: `/products/${p.category_slug ?? "unknown"}/${p.subcategory_slug}/${p.slug}`,
  }));

  // Datastar accepts text/html and patches elements from the body.
  return c.body(searchResultsHtml(results), 200, {
    "Content-Type": "text/html; charset=utf-8",
  });
});

api.get("/api/sse/cart", (c) => {
  const user = c.get("user");
  if (!user) return c.text("Unauthorized", 401);

  return openUserSse(c, user.id, async (stream) => {
    await writePatch(stream, cartBadgeHtml(getCartCount(user.id)));
  });
});

api.post("/api/cart/add", async (c) => {
  const user = c.get("user");
  if (!user) return c.text("Unauthorized", 401);

  const body = await c.req.parseBody();
  const productSlug = String(body.productSlug ?? "");
  if (!productSlug) return c.text("Bad Request", 400);

  addToCart(user.id, productSlug, 1);
  const count = getCartCount(user.id);
  const cart = getDetailedCart(user.id);

  await pushToUser(user.id, [
    cartBadgeHtml(count),
    htmlString(orderCartRegionString(cart, user)),
  ]);

  return c.body(addToCartMsgHtml("Item added to cart"), 200, {
    "Content-Type": "text/html; charset=utf-8",
  });
});

api.post("/api/cart/remove", async (c) => {
  const user = c.get("user");
  if (!user) return c.text("Unauthorized", 401);

  const body = await c.req.parseBody();
  const productSlug = String(body.productSlug ?? "");
  if (!productSlug) return c.text("Bad Request", 400);

  removeFromCart(user.id, productSlug);
  const count = getCartCount(user.id);
  const cart = getDetailedCart(user.id);

  await pushToUser(user.id, [
    cartBadgeHtml(count),
    htmlString(orderCartRegionString(cart, user)),
  ]);

  return c.body(htmlString(orderCartRegionString(cart, user)), 200, {
    "Content-Type": "text/html; charset=utf-8",
  });
});

api.post("/api/cart/anon-render", async (c) => {
  const body = await c.req.parseBody();
  const anon = parseAnonCart(String(body.anonCart ?? "{}"));
  const slugs = Object.keys(anon);
  const products = getProductsBySlugs(slugs);

  const items: CartLine[] = products.map((p) => ({
    ...p,
    quantity: anon[p.slug] ?? 1,
  }));

  return c.body(htmlString(orderCartRegionString(items, null, { anon: true })), 200, {
    "Content-Type": "text/html; charset=utf-8",
  });
});

async function handleAuth(
  c: Context<{ Variables: AppVariables }>,
  mode: "login" | "signup",
) {
  const body = await c.req.parseBody();
  const username = String(body.username ?? "");
  const password = String(body.password ?? "");
  const anonCart = parseAnonCart(String(body.anonCart ?? "{}"));

  const result =
    mode === "signup"
      ? await registerUser(username, password)
      : await authenticateUser(username, password);

  if (!result.ok) {
    return c.html(
      `<!doctype html><html><body><p>${result.error}</p><a href="/order">Back</a></body></html>`,
      400,
    );
  }

  const token = createUserSession(result.user.id);
  setSessionCookie(c, token);
  mergeAnonCart(result.user.id, anonCart);
  setClearAnonCartFlag(c);

  await pushToUser(result.user.id, [
    cartBadgeHtml(getCartCount(result.user.id)),
  ]);

  const referer = c.req.header("referer") as string | undefined;
  const redirectTo =
    referer && referer.includes("/order") ? "/order" : referer || "/";

  return c.redirect(redirectTo, 303);
}

api.post("/auth/login", (c) => handleAuth(c, "login"));
api.post("/auth/signup", (c) => handleAuth(c, "signup"));

api.post("/auth/logout", (c) => {
  destroySession(c);
  return c.redirect("/", 303);
});

api.post("/api/orders/place", async (c) => {
  const user = c.get("user");
  if (!user) return c.redirect("/order", 303);

  try {
    placeOrder(user.id);
    await pushToUser(user.id, [cartBadgeHtml(0)]);
    return c.redirect("/order-history", 303);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Order failed";
    return c.html(
      `<!doctype html><html><body><p>${message}</p><a href="/order">Back to order</a></body></html>`,
      400,
    );
  }
});
