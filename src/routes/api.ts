import { type Context, Hono } from "hono";
import {
  AuthErrorHtml,
  AuthErrorSignals,
  AuthNavHtml,
  safeFormPrefix,
} from "../components/auth/login-forms";
import {
  CartBadgeHtml,
  liveAddToCartMsgPatch,
  liveCartBadgePatch,
} from "../components/cart/cart-badge";
import { OrderCartRegionString } from "../components/cart/order-cart-region";
import { EmptySearchResultsHtml, SearchResultsHtml } from "../components/search/search-results";
import {
  addToCart,
  adjustCartQuantity,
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
  type AppVariables,
  type AuthUser,
  authenticateUser,
  cartOwnerForRead,
  cartOwnerForWrite,
  cartStreamKeyFromContext,
  createUserSession,
  destroySession,
  findGuestForRequest,
  hashPassword,
  isRegisteredUser,
  registerUser,
  setSessionCookie,
  validatePassword,
  validateUsername,
} from "../lib/auth";
import { openSse, pushToStreams, pushToUser, sseElementPatches, writePatch } from "../lib/datastar";
import { escapeHtml } from "../lib/html";
import { htmlToString } from "../lib/html-string";
import { serveOptimizedImage } from "../lib/images";
import { pageContext } from "../lib/page-context";
import { checkPerfAuth, isPerfEndpointPublic, snapshot } from "../lib/perf";
import { createRateLimiter } from "../lib/rate-limit";
import { layoutOptsForPath, starNavigationPatches, starNavigationSignals } from "../lib/star-nav";
import { authRedirectTarget, isValidProductSlug } from "../lib/validate";

export const api = new Hono<{ Variables: AppVariables }>();

function isDatastarRequest(c: Context): boolean {
  return Boolean(c.req.header("Datastar-Request"));
}

function authErrorPage(message: string) {
  return `<!doctype html><html><body><p>${escapeHtml(message)}</p><a href="/order">Back</a></body></html>`;
}

function authErrorResponse(
  c: Context<{ Variables: AppVariables }>,
  mode: "login" | "signup",
  formPrefix: string,
  message: string,
  status: 400 | 429 = 400,
) {
  if (isDatastarRequest(c)) {
    // Datastar only morphs SSE/HTML bodies on HTTP 200; surface the error in-page.
    return sseElementPatches(
      c,
      [AuthErrorHtml(formPrefix, mode, message)],
      AuthErrorSignals(formPrefix),
    );
  }
  return c.html(authErrorPage(message), status);
}

const AUTH_RATE_LIMIT_MESSAGE = "Too many login attempts. Please try again later.";

const authRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: AUTH_RATE_LIMIT_MESSAGE,
  onLimit: async (c) => {
    // Prefer inline SSE errors for Datastar form posts; keep text for other callers.
    if (!isDatastarRequest(c)) return null;
    const mode = c.req.path.endsWith("/signup") ? "signup" : "login";
    let formPrefix = "order";
    try {
      const body = await c.req.parseBody();
      formPrefix = safeFormPrefix(String(body.formPrefix ?? ""));
    } catch {
      // Body may be unreadable; fall back to the default order form ids.
    }
    // Keep Retry-After from the limiter; Datastar still needs HTTP 200 to morph.
    return sseElementPatches(
      c,
      [AuthErrorHtml(formPrefix, mode, AUTH_RATE_LIMIT_MESSAGE)],
      AuthErrorSignals(formPrefix),
    );
  },
});

api.get("/healthz", (c) => c.text("ok", 200, { "Cache-Control": "no-store" }));

api.get("/healthz/perf", (c) => {
  if (!isPerfEndpointPublic()) {
    return c.notFound();
  }
  const auth = checkPerfAuth({
    authHeader: c.req.header("Authorization"),
    queryToken: c.req.query("token"),
  });
  if (auth === "missing") {
    return c.text(
      "Unauthorized: use Authorization: Bearer <PERF_TOKEN> or /healthz/perf?token=<PERF_TOKEN>",
      401,
    );
  }
  if (auth === "invalid") {
    return c.text("Unauthorized", 401);
  }
  return c.json(snapshot(), 200, { "Cache-Control": "no-store" });
});

api.get("/img/:key", async (c) => {
  return serveOptimizedImage(c.req.param("key"), c.req.query("w"), c.req.query("q"));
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

function liveSseChannels(wantsOrderCart: boolean): ("badge" | "order-cart" | "nav")[] {
  return wantsOrderCart ? ["badge", "order-cart", "nav"] : ["badge", "nav"];
}

api.get("/api/sse/cart", (c) => c.redirect("/api/sse/live", 308));

api.get("/api/sse/live", async (c) => {
  const streamKey = cartStreamKeyFromContext(c);
  if (!streamKey) return c.text("Bad Request", 400);
  const user = cartOwnerForRead(c);

  const wantsOrderCart = c.req.query("channel") === "order-cart";
  const channels = liveSseChannels(wantsOrderCart);

  return openSse(c, streamKey, channels, async (stream) => {
    await writePatch(stream, CartBadgeHtml(user ? getCartCount(user.id) : 0));

    if (!wantsOrderCart) return;

    await writePatch(
      stream,
      htmlToString(OrderCartRegionString(user ? getDetailedCart(user.id) : [], user)),
    );
  });
});

api.post("/api/star/navigate", async (c) => {
  if (!isDatastarRequest(c)) return c.text("Bad Request", 400);

  let path = String(c.req.query("path") ?? "").trim();
  if (!path) {
    const body = await c.req.parseBody();
    path = String(body.path ?? "").trim();
  }
  if (!path) return c.text("Bad Request", 400);

  const resolved = layoutOptsForPath(c, path);
  if (!resolved.ok) {
    return c.text("Not Found", resolved.status);
  }

  const pathname = path.includes("?") ? path.slice(0, path.indexOf("?")) : path;
  const ctx = pageContext(c);
  const patches = starNavigationPatches(resolved.opts, ctx.cartOwner);
  const signals = starNavigationSignals(resolved.opts, pathname);

  const streamKey = cartStreamKeyFromContext(c);
  if (!streamKey) return c.text("Bad Request", 400);

  const pushed = await pushToStreams(streamKey, patches, signals);
  if (pushed) {
    return c.body(null, 204);
  }

  return sseElementPatches(c, patches, signals);
});

api.post("/api/cart/add", async (c) => {
  const productSlug = String(c.req.query("productSlug") ?? "");
  if (!isValidProductSlug(productSlug)) return c.text("Bad Request", 400);

  let cartUser: AuthUser;
  try {
    const owner = cartOwnerForWrite(c);
    if (!owner) throw new Error("no cart owner");
    addToCart(owner.id, productSlug, 1);
    cartUser = owner;
  } catch {
    return c.text("Bad Request", 400);
  }

  const streamKey = cartStreamKeyFromContext(c);
  if (!streamKey) return c.body(null, 204);

  const { count, lines: cart } = getCartSummary(cartUser.id);
  const orderCart = htmlToString(OrderCartRegionString(cart, cartUser));

  await pushToStreams(streamKey, [
    liveCartBadgePatch(count),
    liveAddToCartMsgPatch("Item added to cart"),
    { channel: "order-cart", html: orderCart },
  ]);

  return c.body(null, 204);
});

api.post("/api/cart/remove", async (c) => {
  let productSlug = String(c.req.query("productSlug") ?? "");
  if (!productSlug) {
    // Fallback for form-encoded callers.
    const body = await c.req.parseBody();
    productSlug = String(body.productSlug ?? "");
  }
  if (!isValidProductSlug(productSlug)) return c.text("Bad Request", 400);

  const user = cartOwnerForRead(c);
  if (user) removeFromCart(user.id, productSlug);

  const streamKey = cartStreamKeyFromContext(c);
  if (!streamKey) return c.body(null, 204);

  const { count, lines: cart } = user ? getCartSummary(user.id) : { count: 0, lines: [] };
  const orderCart = htmlToString(OrderCartRegionString(cart, user));

  await pushToStreams(streamKey, [
    liveCartBadgePatch(count),
    { channel: "order-cart", html: orderCart },
  ]);

  return c.body(null, 204);
});

function parseCartAdjustDelta(c: Context<{ Variables: AppVariables }>): number | null {
  const raw = c.req.query("delta");
  if (raw === undefined) {
    // parseBody is async; caller handles form fallback in the handler.
    return null;
  }
  const delta = Number(raw);
  if (delta !== 1 && delta !== -1) return null;
  return delta;
}

api.post("/api/cart/adjust", async (c) => {
  let productSlug = String(c.req.query("productSlug") ?? "");
  let delta = parseCartAdjustDelta(c);

  if (!productSlug || delta === null) {
    const body = await c.req.parseBody();
    if (!productSlug) productSlug = String(body.productSlug ?? "");
    if (delta === null) {
      const n = Number(body.delta ?? c.req.query("delta"));
      delta = n === 1 || n === -1 ? n : null;
    }
  }

  if (!isValidProductSlug(productSlug) || delta === null) return c.text("Bad Request", 400);

  const user = cartOwnerForRead(c);
  if (user) adjustCartQuantity(user.id, productSlug, delta);

  const streamKey = cartStreamKeyFromContext(c);
  if (!streamKey) return c.body(null, 204);

  const { count, lines: cart } = user ? getCartSummary(user.id) : { count: 0, lines: [] };
  const orderCart = htmlToString(OrderCartRegionString(cart, user));

  await pushToStreams(streamKey, [
    liveCartBadgePatch(count),
    { channel: "order-cart", html: orderCart },
  ]);

  return c.body(null, 204);
});

async function handleAuth(c: Context<{ Variables: AppVariables }>, mode: "login" | "signup") {
  const body = await c.req.parseBody();
  const username = String(body.username ?? "");
  const password = String(body.password ?? "");
  const formPrefix = safeFormPrefix(String(body.formPrefix ?? ""));
  const guest = findGuestForRequest(c);
  const redirectTo = authRedirectTarget(String(body.returnTo ?? ""), c.req.header("referer"));
  const datastar = isDatastarRequest(c);

  const fail = (message: string) => authErrorResponse(c, mode, formPrefix, message);

  const succeed = async (userId: number) => {
    await pushToUser(userId, [liveCartBadgePatch(getCartCount(userId))]);
    if (datastar) {
      return sseElementPatches(c, [AuthNavHtml(formPrefix, redirectTo)]);
    }
    return c.redirect(redirectTo, 303);
  };

  if (mode === "signup" && guest) {
    const name = validateUsername(username);
    if (!name.ok) return fail(name.error);
    const pw = validatePassword(password);
    if (!pw.ok) return fail(pw.error);
    if (findUserByUsername(name.username)) {
      return fail("Username already taken.");
    }

    const passwordHash = await hashPassword(password);
    const user = promoteGuestUser(guest.id, name.username, passwordHash);
    const token = createUserSession(user.id);
    setSessionCookie(c, token);
    c.set("user", user);

    return succeed(user.id);
  }

  const result =
    mode === "signup"
      ? await registerUser(username, password)
      : await authenticateUser(username, password);

  if (!result.ok) {
    return fail(result.error);
  }

  if (guest && guest.id !== result.user.id) {
    mergeUserCart(guest.id, result.user.id);
    deleteUser(guest.id);
  }

  const token = createUserSession(result.user.id);
  setSessionCookie(c, token);

  return succeed(result.user.id);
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
    await pushToUser(user.id, [liveCartBadgePatch(0)]);
    return c.redirect("/order-history", 303);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Order failed";
    return c.html(
      `<!doctype html><html><body><p>${escapeHtml(message)}</p><a href="/order">Back to cart</a></body></html>`,
      400,
    );
  }
});
