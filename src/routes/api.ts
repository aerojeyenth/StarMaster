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
  ensureTabId,
  findGuestForRequest,
  hashPassword,
  isRegisteredUser,
  registerUser,
  setSessionCookie,
  validatePassword,
  validateUsername,
} from "../lib/auth";
import {
  DEFAULT_SSE_CHANNELS,
  openSse,
  ORDER_SSE_CHANNELS,
  parseSseChannels,
  pushToStreams,
  pushToUser,
  readDocumentTitle,
  setStreamChannelsForKey,
  sseElementPatches,
  writePatch,
} from "../lib/datastar";
import { escapeHtml } from "../lib/html";
import { serveOptimizedImage } from "../lib/images";
import { checkPerfAuth, isPerfEndpointPublic, snapshot } from "../lib/perf";
import { createRateLimiter } from "../lib/rate-limit";
import { renderPage } from "../lib/render-page";
import { isValidProductSlug, safeNavigatePath, safeRedirectPath } from "../lib/validate";

export const api = new Hono<{ Variables: AppVariables }>();

function htmlString(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(htmlString).join("");
  if (node == null || typeof node === "boolean") return "";
  return String(node);
}

function isDatastarRequest(c: Context): boolean {
  return Boolean(c.req.header("Datastar-Request"));
}

async function setOrderCartChannel(
  c: Context<{ Variables: AppVariables }>,
  enabled: boolean,
): Promise<void> {
  const streamKey = cartStreamKeyFromContext(c);
  if (!streamKey) return;

  if (!enabled) {
    setStreamChannelsForKey(streamKey, DEFAULT_SSE_CHANNELS);
    return;
  }

  setStreamChannelsForKey(streamKey, ORDER_SSE_CHANNELS);
  const user = cartOwnerForRead(c);
  const orderCart = htmlString(
    OrderCartRegionString(user ? getDetailedCart(user.id) : [], user),
  );
  await pushToStreams(streamKey, [{ channel: "order-cart", html: orderCart }]);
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

api.get("/api/sse/cart", async (c) => {
  ensureTabId(c);
  const streamKey = cartStreamKeyFromContext(c);
  if (!streamKey) return c.text("Bad Request", 400);
  const user = cartOwnerForRead(c);
  const channels = parseSseChannels(c.req.query("channel"));

  return openSse(c, streamKey, channels, async (stream) => {
    await writePatch(stream, CartBadgeHtml(user ? getCartCount(user.id) : 0));

    if (!channels.includes("order-cart")) return;

    await writePatch(
      stream,
      htmlString(OrderCartRegionString(user ? getDetailedCart(user.id) : [], user)),
    );
  });
});

api.get("/api/sse/order-cart/subscribe", async (c) => {
  if (!isDatastarRequest(c)) return c.text("Bad Request", 400);
  ensureTabId(c);
  await setOrderCartChannel(c, true);
  return c.body(null, 204);
});

api.get("/api/navigate", async (c) => {
  if (!isDatastarRequest(c)) return c.text("Bad Request", 400);

  ensureTabId(c);
  const rawPath = c.req.query("path") ?? "";
  const path = safeNavigatePath(rawPath);
  if (!path) return c.text("Bad Request", 400);

  const rendered = renderPage(c, path);
  if (!rendered) return c.text("Not Found", 404);

  const streamKey = cartStreamKeyFromContext(c);
  if (!streamKey) return c.text("Bad Request", 400);

  const patches: Parameters<typeof pushToStreams>[1] = [
    {
      channel: "route",
      html: rendered.shell,
      mode: "outer",
      selector: "#starmaster-app",
    },
  ];

  const pageTitle = readDocumentTitle(rendered.document);
  if (pageTitle) {
    patches.push({
      channel: "route",
      html: escapeHtml(pageTitle),
      selector: "title",
      mode: "inner",
    });
  }

  await pushToStreams(streamKey, patches);
  await setOrderCartChannel(c, path === "/order");

  const title = readDocumentTitle(rendered.document);
  if (title) c.header("X-StarMaster-Title", title);

  return c.body(null, 204);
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
  const orderCart = htmlString(OrderCartRegionString(cart, cartUser));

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
  const orderCart = htmlString(OrderCartRegionString(cart, user));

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
  const redirectTo = safeRedirectPath(c.req.header("referer"));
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
      `<!doctype html><html><body><p>${escapeHtml(message)}</p><a href="/order">Back to order</a></body></html>`,
      400,
    );
  }
});
