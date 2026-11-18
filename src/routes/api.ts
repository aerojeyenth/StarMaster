import { Hono, type Context } from "hono";
import {
  authenticateUser,
  createUserSession,
  destroySession,
  findCartUser,
  findGuestForRequest,
  findOrCreateCartUser,
  hashPassword,
  isRegisteredUser,
  registerUser,
  resolveCartIdentity,
  setSessionCookie,
  type AppVariables,
} from "../lib/auth";
import {
  openSse,
  pushToStreams,
  pushToUser,
  writePatch,
} from "../lib/datastar";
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
  AddToCartMsgHtml,
  CartBadgeHtml,
} from "../components/cart/cart-badge";
import { OrderCartRegionString } from "../components/cart/order-cart-region";
import {
  EmptySearchResultsHtml,
  SearchResultsHtml,
} from "../components/search/search-results";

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
    return c.body(EmptySearchResultsHtml(), 200, {
      "Content-Type": "text/html; charset=utf-8",
      "datastar-selector": "#search-dropdown-results",
    });
  }

  const results = searchProducts(q).map((p) => ({
    ...p,
    href: `/products/${p.category_slug ?? "unknown"}/${p.subcategory_slug}/${p.slug}`,
  }));

  return c.body(SearchResultsHtml(results), 200, {
    "Content-Type": "text/html; charset=utf-8",
  });
});

api.get("/api/sse/cart", async (c) => {
  const identity = await resolveCartIdentity(c);
  if (!identity) return c.text("Unauthorized", 401);
  const user = findCartUser(identity);

  const channel =
    c.req.query("channel") === "order-cart" ? "order-cart" : "badge";

  return openSse(c, identity.streamKey, [channel], async (stream) => {
    if (channel === "badge") {
      await writePatch(stream, CartBadgeHtml(user ? getCartCount(user.id) : 0));
      return;
    }

    await writePatch(
      stream,
      htmlString(
        OrderCartRegionString(user ? getDetailedCart(user.id) : [], user),
      ),
    );
  });
});

api.post("/api/cart/add", async (c) => {
  const identity = await resolveCartIdentity(c);
  if (!identity) return c.text("Unauthorized", 401);

  const productSlug = String(c.req.query("productSlug") ?? "");
  if (!productSlug) return c.text("Bad Request", 400);

  const user = findOrCreateCartUser(identity);
  addToCart(user.id, productSlug, 1);
  const count = getCartCount(user.id);
  const cart = getDetailedCart(user.id);

  const orderCart = htmlString(OrderCartRegionString(cart, user));
  await pushToStreams(identity.streamKey, [
    CartBadgeHtml(count),
    { channel: "order-cart", html: orderCart },
  ]);

  return c.body(AddToCartMsgHtml("Item added to cart"), 200, {
    "Content-Type": "text/html; charset=utf-8",
  });
});

api.post("/api/cart/remove", async (c) => {
  const identity = await resolveCartIdentity(c);
  if (!identity) return c.text("Unauthorized", 401);

  let productSlug = String(c.req.query("productSlug") ?? "");
  if (!productSlug) {
    // Fallback for form-encoded callers.
    const body = await c.req.parseBody();
    productSlug = String(body.productSlug ?? "");
    if (!productSlug) return c.text("Bad Request", 400);
  }

  const user = findCartUser(identity);
  if (user) removeFromCart(user.id, productSlug);

  const count = user ? getCartCount(user.id) : 0;
  const cart = user ? getDetailedCart(user.id) : [];
  const orderCart = htmlString(OrderCartRegionString(cart, user));

  await pushToStreams(identity.streamKey, [
    CartBadgeHtml(count),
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
  const guest = await findGuestForRequest(c);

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
    const token = createUserSession(user.id);
    setSessionCookie(c, token);
    c.set("user", user);

    await pushToUser(user.id, [CartBadgeHtml(getCartCount(user.id))]);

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
    CartBadgeHtml(getCartCount(result.user.id)),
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
    await pushToUser(user.id, [CartBadgeHtml(0)]);
    return c.redirect("/order-history", 303);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Order failed";
    return c.html(
      `<!doctype html><html><body><p>${message}</p><a href="/order">Back to order</a></body></html>`,
      400,
    );
  }
});
