import type { Context } from "hono";
import type { PageModule } from "@/app/page-module";
import type { OrderHistoryView } from "@/components/orders/order-history-region";
import type { AppVariables } from "@/lib/auth";
import { type AuthUser, isRegisteredUser } from "@/lib/auth";
import { metaDescription } from "@/lib/html";
import { loadOrderHistoryView } from "@/lib/order-history-paging";
import { OrderHistoryPage } from "./page";

type OrderHistoryData = {
  user: AuthUser | null;
  view: OrderHistoryView | null;
};

export const orderHistoryModule: PageModule<OrderHistoryData> = {
  loader: (c: Context<{ Variables: AppVariables }>) => {
    const user = c.get("user");
    const view =
      user && isRegisteredUser(user)
        ? loadOrderHistoryView(user.id, {
            pageQuery: c.req.query("page"),
            sizeQuery: c.req.query("size"),
          })
        : null;
    return {
      user: isRegisteredUser(user) ? user : null,
      view,
    };
  },
  meta: (data) => ({
    title: "Orders",
    description: metaDescription("View your past orders and purchase history on StarMaster."),
    withSidebar: false,
    liveProfile: "history",
    datastarIntl: isRegisteredUser(data.user),
    pageStyles: ["order-history"],
  }),
  Page: (data) => OrderHistoryPage(data.user, data.view),
};
