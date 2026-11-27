import { liveCartBadgePatch, liveCartFeedbackPatch } from "../components/cart/cart-badge";
import { liveOrderPlacedToastPatch } from "../components/layout/toast";
import { OrderCartRegionString } from "../components/cart/order-cart-region";
import { liveOrderHistoryPatch } from "../components/orders/order-history-region";
import { liveSearchDropdownPatch } from "../components/search/search-results";
import { getCartSummary } from "../db/queries";
import type { AuthUser } from "./auth";
import { type LivePatch, liveBus, type StreamKey } from "./datastar";
import { loadOrderHistoryLiveView } from "./order-history-paging";

function htmlString(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(htmlString).join("");
  if (node == null || typeof node === "boolean") return "";
  return String(node);
}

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

/** Principal fan-out after checkout (badge always; cart lines / history only if subscribed). */
export async function publishOrderPlacedUpdate(
  streamKey: StreamKey,
  userId: number,
  user: AuthUser,
): Promise<void> {
  const patches: LivePatch[] = [liveCartBadgePatch(0)];

  if (liveBus.hasSubscribers(streamKey, "cart.lines")) {
    patches.push({
      topic: "cart.lines",
      html: htmlString(OrderCartRegionString([], user)),
    });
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

/** Page-local order-placed toast on the cart page (not user-wide fan-out). */
export async function publishOrderPlacedFeedback(streamKey: StreamKey): Promise<void> {
  await liveBus.publish(streamKey, [liveOrderPlacedToastPatch()]);
}
