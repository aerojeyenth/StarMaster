import { Hono } from "hono";
import { allCartBadgesHtml } from "../components/cart/cart-badge";
import { OrderCartRegionString } from "../components/cart/order-cart-region";
import { OrderHistoryRegionString } from "../components/orders/order-history-region";
import { getCartCount, getDetailedCart } from "../db/queries";
import {
  type AppVariables,
  cartOwnerForRead,
  cartStreamKeyFromContext,
  isRegisteredUser,
  pageStreamKeyFromContext,
} from "../lib/auth";
import { type LiveSseExtraTrack, openLiveSse, writePatch } from "../lib/datastar";
import { type PrincipalLiveTopic, parseLiveTopicsQuery } from "../lib/live-profile";
import { loadOrderHistoryLiveView } from "../lib/order-history-paging";

export const live = new Hono<{ Variables: AppVariables }>();

/** Fan-out on `page:${pageInstanceId}` instead of the cart principal key. */
const PAGE_LOCAL_TOPICS: readonly PrincipalLiveTopic[] = ["search.dropdown", "cart.feedback"];
const pageLocalTopicSet = new Set<string>(PAGE_LOCAL_TOPICS);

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

  const pageKey = pageStreamKeyFromContext(c);
  const pageLocalRequested = topics.filter((t) => pageLocalTopicSet.has(t));
  const busTopics = topics.filter((t) => !pageLocalTopicSet.has(t));
  const extraTracks: LiveSseExtraTrack[] =
    pageKey && pageLocalRequested.length > 0 ? [{ key: pageKey, topics: pageLocalRequested }] : [];

  return openLiveSse(
    c,
    streamKey,
    busTopics,
    async (stream) => {
      if (topics.includes("cart.badge")) {
        await writePatch(stream, allCartBadgesHtml(user ? getCartCount(user.id) : 0));
      }

      if (topics.includes("cart.lines")) {
        await writePatch(
          stream,
          htmlString(OrderCartRegionString(user ? getDetailedCart(user.id) : [], user)),
        );
      }

      if (topics.includes("orders.history") && user && isRegisteredUser(user)) {
        await writePatch(stream, OrderHistoryRegionString(loadOrderHistoryLiveView(user.id)));
      }
    },
    extraTracks,
  );
});
