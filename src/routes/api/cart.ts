import type { Context } from "hono";
import { Hono } from "hono";
import { addToCartFeedbackSsePatch } from "@/components/cart/cart-badge";
import { addToCart, addToCartForTab, adjustCartQuantity, removeFromCart } from "@/db/queries";
import {
  type AppVariables,
  type AuthUser,
  cartOwnerForRead,
  cartStreamKeyFromContext,
  isRegisteredUser,
  isValidTabId,
  pageStreamKeyFromContext,
} from "@/lib/auth";
import { liveBus, sseElementPatches } from "@/lib/datastar";
import { publishAddToCartFeedback, publishCartPrincipalUpdate } from "@/lib/live-publish";
import { isValidProductSlug } from "@/lib/validate";
import { isDatastarRequest } from "./_shared";

export const cartRoutes = new Hono<{ Variables: AppVariables }>();

cartRoutes.post("/api/cart/add", async (c) => {
  const productSlug = String(c.req.query("productSlug") ?? "");
  if (!isValidProductSlug(productSlug)) return c.text("Bad Request", 400);

  let cartUser: AuthUser;
  try {
    const user = c.get("user");
    if (isRegisteredUser(user)) {
      addToCart(user.id, productSlug, 1);
      cartUser = user;
    } else {
      const tabId = c.get("tabId");
      if (!isValidTabId(tabId)) throw new Error("no cart owner");
      cartUser = addToCartForTab(tabId, productSlug, 1);
    }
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

cartRoutes.post("/api/cart/remove", async (c) => {
  let productSlug = String(c.req.query("productSlug") ?? "");
  if (!productSlug) {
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
  if (raw === undefined) return null;
  const delta = Number(raw);
  if (delta !== 1 && delta !== -1) return null;
  return delta;
}

cartRoutes.post("/api/cart/adjust", async (c) => {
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
