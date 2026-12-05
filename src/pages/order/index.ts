import type { Context } from "hono";
import type { PageModule } from "@/app/page-module";
import { cartOwnerFromContext } from "@/app/page-response";
import type { CartLine } from "@/db/queries";
import { getDetailedCart } from "@/db/queries";
import type { AppVariables } from "@/lib/auth";
import { type AuthUser, isRegisteredUser } from "@/lib/auth";
import { metaDescription } from "@/lib/html";
import { OrderPage } from "./page";

type OrderData = { items: CartLine[]; user: AuthUser | null };

export const orderModule: PageModule<OrderData> = {
  loader: (c: Context<{ Variables: AppVariables }>) => {
    const user = c.get("user");
    const cartOwner = cartOwnerFromContext(c);
    const items = cartOwner ? getDetailedCart(cartOwner.id) : [];
    return {
      items,
      user: isRegisteredUser(user) ? user : null,
    };
  },
  meta: () => ({
    title: "Cart",
    description: metaDescription("Review items in your cart and check out on StarMaster."),
    withSidebar: false,
    liveProfile: "order",
    pageStyles: ["order"],
  }),
  Page: (data) => OrderPage(data.items, data.user),
};
