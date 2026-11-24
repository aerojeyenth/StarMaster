import { Hono } from "hono";
import { CartBadgeHtml } from "../components/cart/cart-badge";
import { OrderCartRegionString } from "../components/cart/order-cart-region";
import { OrderHistoryRegionString } from "../components/orders/order-history-region";
import { getCartCount, getDetailedCart, getOrderHistory } from "../db/queries";
import {
  type AppVariables,
  cartOwnerForRead,
  cartStreamKeyFromContext,
  isRegisteredUser,
  tabStreamKeyFromContext,
} from "../lib/auth";
import { type LiveSseExtraTrack, openLiveSse, writePatch } from "../lib/datastar";
import { parseLiveTopicsQuery } from "../lib/live-profile";

export const live = new Hono<{ Variables: AppVariables }>();

function htmlString(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(htmlString).join("");
  if (node == null || typeof node === "boolean") return "";
  return String(node);
}

live.get("/live", async (c) => {
  const streamKey = cartStreamKeyFromContext(c);
  if (!streamKey) return c.text("Bad Request", 400);

  const topics = parseLiveTopicsQuery(c.req.query("topics"));
  if (!topics) return c.text("Bad Request", 400);

  const user = cartOwnerForRead(c);

  const tabKey = tabStreamKeyFromContext(c);
  const tabLocalSearch = topics.includes("search.dropdown") && tabKey && tabKey !== streamKey;
  const busTopics = tabLocalSearch ? topics.filter((t) => t !== "search.dropdown") : topics;
  const extraTracks: LiveSseExtraTrack[] = tabLocalSearch
    ? [{ key: tabKey, topics: ["search.dropdown"] }]
    : [];

  return openLiveSse(c, streamKey, busTopics, async (stream) => {
    if (topics.includes("cart.badge")) {
      await writePatch(stream, CartBadgeHtml(user ? getCartCount(user.id) : 0));
    }

    if (topics.includes("cart.lines")) {
      await writePatch(
        stream,
        htmlString(OrderCartRegionString(user ? getDetailedCart(user.id) : [], user)),
      );
    }

    if (topics.includes("orders.history") && user && isRegisteredUser(user)) {
      await writePatch(stream, OrderHistoryRegionString(getOrderHistory(user.id)));
    }
  }, extraTracks);
});
