import { Hono } from "hono";
import { allCartBadgesHtml } from "@/components/cart/cart-badge";
import { OrderCartRegionHtml } from "@/components/cart/order-cart-region";
import { orderFailedToastPatch, orderPlacedToastPatch } from "@/components/layout/toast";
import { orderHistorySseFragments } from "@/components/orders/order-history-region";
import {
  type CartLine,
  getDetailedCartForCheckout,
  placeOrder,
  wasOrderPlacedRecently,
} from "@/db/queries";
import {
  type AppVariables,
  type AuthUser,
  cartStreamKeyFromContext,
  isRegisteredUser,
  readDatastarSignals,
} from "@/lib/auth";
import { sseElementPatches, userStreamKey } from "@/lib/datastar";
import { escapeHtml } from "@/lib/html";
import { publishOrderPlacedUpdate } from "@/lib/live-publish";
import { loadOrderHistoryView } from "@/lib/order-history-paging";
import { isDatastarRequest } from "./_shared";

export const orderRoutes = new Hono<{ Variables: AppVariables }>();

orderRoutes.get("/api/orders/history", async (c) => {
  const user = c.get("user");
  if (!isRegisteredUser(user)) return c.text("Unauthorized", 401);
  if (!isDatastarRequest(c)) return c.text("Bad Request", 400);

  const signals = await readDatastarSignals(c);
  const view = loadOrderHistoryView(user.id, { signals });
  return sseElementPatches(c, orderHistorySseFragments(view));
});

/**
 * Datastar applies a response body only when the status is 200. A 204 leaves the
 * cart and toast on the long-lived `/live` stream, which iOS often does not paint.
 * A 400 is dropped entirely, so a retry after a cleared cart looks like a no-op.
 */
function checkoutPatches(
  user: AuthUser,
  items: CartLine[],
  toast: { html: string; mode: "replace" },
) {
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  return [
    toast,
    { html: OrderCartRegionHtml(items, user), mode: "replace" as const },
    { html: allCartBadgesHtml(count, { pulse: true }), mode: "replace" as const },
  ];
}

orderRoutes.post("/api/orders/place", async (c) => {
  const user = c.get("user");
  if (!isRegisteredUser(user)) return c.redirect("/order", 303);

  const streamKey = cartStreamKeyFromContext(c) ?? userStreamKey(user.id);

  try {
    placeOrder(user.id);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Order failed";
    if (!isDatastarRequest(c)) {
      return c.html(
        `<!doctype html><html><body><p>${escapeHtml(message)}</p><a href="/order">Back to cart</a></body></html>`,
        400,
      );
    }

    // The order already committed and this request is the iPhone retry.
    if (message === "Cart is empty" && wasOrderPlacedRecently(user.id)) {
      await publishOrderPlacedUpdate(streamKey, user.id, user);
      return sseElementPatches(c, checkoutPatches(user, [], orderPlacedToastPatch()));
    }

    const items = getDetailedCartForCheckout(user.id);
    const toastMessage = message === "Cart is empty" ? "Your cart is empty." : message;
    return sseElementPatches(c, checkoutPatches(user, items, orderFailedToastPatch(toastMessage)));
  }

  await publishOrderPlacedUpdate(streamKey, user.id, user);
  if (isDatastarRequest(c)) {
    return sseElementPatches(c, checkoutPatches(user, [], orderPlacedToastPatch()));
  }
  return c.redirect("/order-history", 303);
});
