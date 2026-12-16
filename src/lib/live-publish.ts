import { htmlString } from "@/lib/html/render-string";
import { liveCartBadgePatch, liveCartFeedbackPatch } from "../components/cart/cart-badge";
import { OrderCartRegionHtml, OrderCartRegionString } from "../components/cart/order-cart-region";
import { liveOrderPlacedToastPatch } from "../components/layout/toast";
import { liveOrderHistoryPatch } from "../components/orders/order-history-region";
import { liveSearchDropdownPatch } from "../components/search/search-results";
import { liveWishlistBtnPatch } from "../components/wishlist/add-to-wishlist-btn";
import { liveWishlistBoardPatch } from "../components/wishlist/wishlist-board";
import { liveWishlistFeedbackPatch } from "../components/wishlist/wishlist-feedback";
import { getCartSummary, getWishlistBoard } from "../db/queries";
import type { AuthUser } from "./auth";
import { type LivePatch, liveBus, type StreamKey, userStreamKey } from "./datastar";
import { loadOrderHistoryLiveView } from "./order-history-paging";

/** Principal fan-out after cart mutations (badge always; lines only if subscribed). */
export async function publishCartPrincipalUpdate(
  streamKey: StreamKey,
  cartUser: AuthUser | null,
): Promise<void> {
  const userId = cartUser?.id;
  const { count, lines: cart } = userId ? getCartSummary(userId) : { count: 0, lines: [] };

  const patches: LivePatch[] = [liveCartBadgePatch(count)];

  if (liveBus.hasSubscribers(streamKey, "cart.lines")) {
    patches.push({
      topic: "cart.lines",
      html: htmlString(OrderCartRegionString(cart, cartUser)),
    });
  }

  await liveBus.publish(streamKey, patches);
}

/**
 * Principal fan-out after checkout. Badge, toast, and the cart region all ride
 * `cart.badge` so every open tab gets them. `replace` swaps `#order-cart-region`
 * outright; a morph of the inner list was leaving the old lines on screen.
 * Order history still goes only to tabs subscribed to that topic.
 */
export async function publishOrderPlacedUpdate(
  streamKey: StreamKey,
  userId: number,
  user: AuthUser,
): Promise<void> {
  const emptyCart: LivePatch = {
    topic: "cart.badge",
    html: OrderCartRegionHtml([], user),
    mode: "replace",
  };
  const patches: LivePatch[] = [liveCartBadgePatch(0), liveOrderPlacedToastPatch(), emptyCart];

  if (liveBus.hasSubscribers(streamKey, "cart.lines")) {
    patches.push({ ...emptyCart, topic: "cart.lines" });
  }

  if (liveBus.hasSubscribers(streamKey, "orders.history")) {
    patches.push(liveOrderHistoryPatch(loadOrderHistoryLiveView(userId)));
  }

  await liveBus.publish(streamKey, patches);
}

/** Page-local search dropdown patch (not user-wide fan-out). */
export async function publishSearchDropdownUpdate(
  streamKey: StreamKey,
  html: string,
): Promise<void> {
  await liveBus.publish(streamKey, [liveSearchDropdownPatch(html)]);
}

/** Page-local add-to-cart toast (not user-wide fan-out). */
export async function publishAddToCartFeedback(
  streamKey: StreamKey,
  message: string,
): Promise<void> {
  await liveBus.publish(streamKey, [liveCartFeedbackPatch(message)]);
}

/** User-wide wishlist board after any wishlist mutation (only if a tab subscribes). */
export async function publishWishlistBoardUpdate(userId: number): Promise<void> {
  const key = userStreamKey(userId);
  if (!liveBus.hasSubscribers(key, "wishlist.board")) return;
  await liveBus.publish(key, [liveWishlistBoardPatch(getWishlistBoard(userId))]);
}

/** Page-local wishlist toggle feedback on product pages (not user-wide fan-out). */
export async function publishWishlistProductFeedback(
  streamKey: StreamKey,
  message: string,
  productSlug: string,
  onWishlist: boolean,
): Promise<void> {
  await liveBus.publish(streamKey, [
    liveWishlistFeedbackPatch(message),
    liveWishlistBtnPatch(productSlug, onWishlist),
  ]);
}
