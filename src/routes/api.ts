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
  validatePassword,
  validateUsername,
  type AppVariables,
} from "../lib/auth";
import {
  openSse,
  pushToStreams,
  pushToUser,
  writePatch,
} from "../lib/datastar";
import { escapeHtml } from "../lib/html";
import { serveOptimizedImage } from "../lib/images";
import { createRateLimiter } from "../lib/rate-limit";
import { isValidProductSlug, safeRedirectPath } from "../lib/validate";
import {
  addToCart,
  deleteUser,
  findUserByUsername,
  getCartCount,
  getCartSummary,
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

function authErrorPage(message: string) {
  return `<!doctype html><html><body><p>${escapeHtml(message)}</p><a href="/order">Back</a></body></html>`;
}

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: "Too many login attempts. Please try again later.",
});

api.get("/healthz", (c) =>
  c.text("ok", 200, { "Cache-Control": "no-store" }),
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
  const cacheHeaders = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
  } as const;

  if (!q) {
    return c.body(EmptySearchResultsHtml(), 200, {
      ...cacheHeaders,
      "datastar-selector": "#search-dropdown-results",
    });
  }

  const results = searchProducts(q).map((p) => ({
    ...p,
    href: `/products/${p.category_slug ?? "unknown"}/${p.subcategory_slug}/${p.slug}`,
  }));

  return c.body(SearchResultsHtml(results), 200, cacheHeaders);
});

api.get("/api/sse/cart", async (c) => {
  const identity = await resolveCartIdentity(c);
  if (!identity) return c.text("Unauthorized", 401);
  const user = findCartUser(identity);

  // order-cart also includes badge so /order can use a single SSE connection.
  const wantsOrderCart = c.req.query("channel") === "order-cart";
  const channels = wantsOrderCart
    ? (["badge", "order-cart"] as const)
    : (["badge"] as const);

  return openSse(c, identity.streamKey, [...channels], async (stream) => {
    await writePatch(stream, CartBadgeHtml(user ? getCartCount(user.id) : 0));

    if (!wantsOrderCart) return;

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
  if (!isValidProductSlug(productSlug)) return c.text("Bad Request", 400);

  const user = findOrCreateCartUser(identity);
  try {
    addToCart(user.id, productSlug, 1);
  } catch {
    return c.text("Bad Request", 400);
  }
  const { count, lines: cart } = getCartSummary(user.id);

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
  }
  if (!isValidProductSlug(productSlug)) return c.text("Bad Request", 400);

  const user = findCartUser(identity);
  if (user) removeFromCart(user.id, productSlug);

  const { count, lines: cart } = user
    ? getCartSummary(user.id)
    : { count: 0, lines: [] };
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
    const name = validateUsername(username);
    if (!name.ok) return c.html(authErrorPage(name.error), 400);
    const pw = validatePassword(password);
    if (!pw.ok) return c.html(authErrorPage(pw.error), 400);
    if (findUserByUsername(name.username)) {
      return c.html(authErrorPage("Username already taken."), 400);
    }

    const passwordHash = await hashPassword(password);
    const user = promoteGuestUser(guest.id, name.username, passwordHash);
    const token = createUserSession(user.id);
    setSessionCookie(c, token);
    c.set("user", user);

    await pushToUser(user.id, [CartBadgeHtml(getCartCount(user.id))]);

    return c.redirect(safeRedirectPath(c.req.header("referer")), 303);
  }

  const result =
    mode === "signup"
      ? await registerUser(username, password)
      : await authenticateUser(username, password);

  if (!result.ok) {
    return c.html(authErrorPage(result.error), 400);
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

  return c.redirect(safeRedirectPath(c.req.header("referer")), 303);
}

api.post("/auth/login", authRateLimit, (c) => handleAuth(c, "login"));
api.post("/auth/signup", authRateLimit, (c) => handleAuth(c, "signup"));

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
      `<!doctype html><html><body><p>${escapeHtml(message)}</p><a href="/order">Back to order</a></body></html>`,
      400,
    );
  }
});
