import { Hono } from "hono";
import { orderPlacedToastPatch } from "@/components/layout/toast";
import { orderHistorySseFragments } from "@/components/orders/order-history-region";
import { placeOrder } from "@/db/queries";
import {
  type AppVariables,
  cartStreamKeyFromContext,
  isRegisteredUser,
  pageStreamKeyFromContext,
  readDatastarSignals,
} from "@/lib/auth";
import { liveBus, sseElementPatches, userStreamKey } from "@/lib/datastar";
import { escapeHtml } from "@/lib/html";
import { publishOrderPlacedFeedback, publishOrderPlacedUpdate } from "@/lib/live-publish";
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

orderRoutes.post("/api/orders/place", async (c) => {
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
