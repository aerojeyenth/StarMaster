import { Hono, type Context } from "hono";
import type { AppVariables } from "../lib/auth";
import {
  authenticateUser,
  createUserSession,
  destroySession,
  hashPassword,
  isRegisteredUser,
  registerUser,
  setSessionCookie,
} from "../lib/auth";
import { openUserSse, pushToUser, writePatch } from "../lib/datastar";
import { PLACEHOLDER_SVG, serveOptimizedImage } from "../lib/images";
import {
  addToCart,
  deleteUser,
  findUserByUsername,
  getCartCount,
  getDetailedCart,
  mergeUserCart,
  placeOrder,
  promoteGuestUser,
  removeFromCart,
  searchProducts,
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

  // Layout subscribes to badge; /order also opens channel=order-cart.
  // Never push #order-cart-region to pages that don't have it.
  const channel =
    c.req.query("channel") === "order-cart" ? "order-cart" : "badge";

  return openUserSse(c, user.id, [channel], async (stream) => {
    if (channel === "badge") {
      await writePatch(stream, cartBadgeHtml(getCartCount(user.id)));
      return;
    }

    await writePatch(
      stream,
      htmlString(orderCartRegionString(getDetailedCart(user.id), user)),
    );
  });
});

api.post("/api/cart/add", async (c) => {
  const user = c.get("user");
  if (!user) return c.text("Unauthorized", 401);

  const productSlug = String(
    c.req.query("productSlug") ?? (await c.req.parseBody()).productSlug ?? "",
  );
  if (!productSlug) return c.text("Bad Request", 400);

  addToCart(user.id, productSlug, 1);
  const count = getCartCount(user.id);
  const cart = getDetailedCart(user.id);

  const orderCart = htmlString(orderCartRegionString(cart, user));
  await pushToUser(user.id, [
    cartBadgeHtml(count),
    { channel: "order-cart", html: orderCart },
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
  const orderCart = htmlString(orderCartRegionString(cart, user));

  await pushToUser(user.id, [
    cartBadgeHtml(count),
    { channel: "order-cart", html: orderCart },
  ]);

  return c.body(orderCart, 200, {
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
  const current = c.get("user");
  const guest = current?.is_guest ? current : null;

  if (mode === "signup" && guest) {
    const trimmed = username.trim();
    if (trimmed.length < 2 || trimmed.length > 50) {
      return c.html(
        `<!doctype html><html><body><p>Username must be 2–50 characters.</p><a href="/order">Back</a></body></html>`,
        400,
      );
    }
    if (password.length < 4 || password.length > 100) {
      return c.html(
        `<!doctype html><html><body><p>Password must be 4–100 characters.</p><a href="/order">Back</a></body></html>`,
        400,
      );
    }
    if (findUserByUsername(trimmed)) {
      return c.html(
        `<!doctype html><html><body><p>Username already taken.</p><a href="/order">Back</a></body></html>`,
        400,
      );
    }

    const passwordHash = await hashPassword(password);
    const user = promoteGuestUser(guest.id, trimmed, passwordHash);
    c.set("user", user);

    await pushToUser(user.id, [cartBadgeHtml(getCartCount(user.id))]);

    const referer = c.req.header("referer") as string | undefined;
    const redirectTo =
      referer && referer.includes("/order") ? "/order" : referer || "/";
    return c.redirect(redirectTo, 303);
  }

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

  if (guest && guest.id !== result.user.id) {
    mergeUserCart(guest.id, result.user.id);
    deleteUser(guest.id);
  }

  const token = createUserSession(result.user.id);
  setSessionCookie(c, token);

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
  if (!isRegisteredUser(user)) return c.redirect("/order", 303);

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
