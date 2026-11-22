import { liveCartBadgePatch } from "../components/cart/cart-badge";
import { OrderCartRegionString } from "../components/cart/order-cart-region";
import { getCartSummary } from "../db/queries";
import type { AuthUser } from "./auth";
import { type LivePatch, liveBus, type StreamKey } from "./datastar";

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
