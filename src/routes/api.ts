import { type Context, Hono } from "hono";
import {
  AuthErrorHtml,
  AuthErrorSignals,
  AuthNavHtml,
  safeFormPrefix,
} from "../components/auth/login-forms";
import { addToCartFeedbackSsePatch, liveCartBadgePatch } from "../components/cart/cart-badge";
import { orderHistorySseFragments } from "../components/orders/order-history-region";
import { EmptySearchResultsHtml, SearchResultsHtml } from "../components/search/search-results";
import {
  addToCart,
  adjustCartQuantity,
  deleteUser,
  findUserByUsername,
  getCartCount,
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
  pageStreamKeyFromContext,
  readDatastarSignals,
  registerUser,
  setSessionCookie,
  validatePassword,
  validateUsername,
} from "../lib/auth";
import { liveBus, pushToUser, sseElementPatches, userStreamKey } from "../lib/datastar";
import { escapeHtml } from "../lib/html";
import { serveOptimizedImage } from "../lib/images";
import { orderPlacedToastPatch } from "../components/layout/toast";
import {
  publishAddToCartFeedback,
  publishCartPrincipalUpdate,
  publishOrderPlacedFeedback,
  publishOrderPlacedUpdate,
  publishSearchDropdownUpdate,
} from "../lib/live-publish";
import { loadOrderHistoryView } from "../lib/order-history-paging";
import { checkPerfAuth, isPerfEndpointPublic, snapshot } from "../lib/perf";
import { createRateLimiter } from "../lib/rate-limit";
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

function searchTermFromRequest(c: Context<{ Variables: AppVariables }>): string {
  const fromQuery = (c.req.query("q") ?? "").trim();
  if (fromQuery) return fromQuery;
  // Default @get sends signals in the `datastar` query param (`contentType: 'form'` does not).
  const signals = c.req.query("datastar");
  if (signals) {
    try {
      const q = (JSON.parse(signals) as Record<string, unknown>).q;
      if (typeof q === "string") return q.trim();
    } catch {
      // ignore malformed datastar payload
    }
  }
  return "";
}

api.get("/api/search", async (c) => {
  const q = searchTermFromRequest(c);
  const pageKey = pageStreamKeyFromContext(c);

  const html = !q
    ? EmptySearchResultsHtml()
    : SearchResultsHtml(
        searchProducts(q).map((p) => ({
          ...p,
          href: `/products/${p.category_slug ?? "unknown"}/${p.subcategory_slug}/${p.slug}`,
        })),
      );

  if (pageKey) {
    await publishSearchDropdownUpdate(pageKey, html);
  } else if (isDatastarRequest(c)) {
    return c.text("Bad Request", 400);
  }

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
  if (streamKey) {
    await publishCartPrincipalUpdate(streamKey, cartUser);
  }

  const pageKey = pageStreamKeyFromContext(c);
  if (pageKey && liveBus.hasSubscribers(pageKey, "cart.feedback")) {
    await publishAddToCartFeedback(pageKey, "Item added to cart");
    return c.body(null, 204);
  }
  if (isDatastarRequest(c)) {
    return sseElementPatches(c, [addToCartFeedbackSsePatch("Item added to cart")]);
  }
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
  if (streamKey) {
    await publishCartPrincipalUpdate(streamKey, user);
  }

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
  if (streamKey) {
    await publishCartPrincipalUpdate(streamKey, user);
  }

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

api.get("/api/orders/history", async (c) => {
  const user = c.get("user");
  if (!isRegisteredUser(user)) return c.text("Unauthorized", 401);
  if (!isDatastarRequest(c)) return c.text("Bad Request", 400);

  const signals = await readDatastarSignals(c);
  const view = loadOrderHistoryView(user.id, { signals });
  return sseElementPatches(c, orderHistorySseFragments(view));
});

api.post("/api/orders/place", async (c) => {
  const user = c.get("user");
  if (!isRegisteredUser(user)) return c.redirect("/order", 303);

  try {
    placeOrder(user.id);
    const streamKey = cartStreamKeyFromContext(c) ?? userStreamKey(user.id);
    await publishOrderPlacedUpdate(streamKey, user.id, user);

    const pageKey = pageStreamKeyFromContext(c);
    if (pageKey && liveBus.hasSubscribers(pageKey, "cart.feedback")) {
      await publishOrderPlacedFeedback(pageKey);
      return c.body(null, 204);
    }
    if (isDatastarRequest(c)) {
      return sseElementPatches(c, [orderPlacedToastPatch()]);
    }
    return c.redirect("/order-history", 303);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Order failed";
    return c.html(
      `<!doctype html><html><body><p>${escapeHtml(message)}</p><a href="/order">Back to cart</a></body></html>`,
      400,
    );
  }
});
