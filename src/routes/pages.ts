import { Hono } from "hono";
import { renderPage } from "@/app/page-response";
import { touchPresence } from "@/lib/analytics";
import { type AppVariables, ensureTabId } from "@/lib/auth";
import { analyticsModule } from "@/pages/analytics";
import { architectureModule } from "@/pages/architecture";
import { categoryHttpStatus, categoryModule } from "@/pages/category";
import { collectionHttpStatus, collectionModule } from "@/pages/collection";
import { homeModule } from "@/pages/home";
import { orderModule } from "@/pages/order";
import { orderHistoryModule } from "@/pages/order-history";
import { productHttpStatus, productModule } from "@/pages/product";
import { wishlistModule } from "@/pages/wishlist";
import { subcategoryHttpStatus, subcategoryModule } from "@/pages/subcategory";

export const pages = new Hono<{ Variables: AppVariables }>();

pages.use("*", async (c, next) => {
  ensureTabId(c);
  touchPresence(c.get("tabId"));
  c.header("Cache-Control", "private, no-cache");
  await next();
});

pages.get("/", (c) => renderPage(c, homeModule));

pages.get("/architecture", (c) => renderPage(c, architectureModule));

pages.get("/analytics", (c) => renderPage(c, analyticsModule));

pages.get("/order", (c) => renderPage(c, orderModule));

pages.get("/order-history", (c) => renderPage(c, orderHistoryModule));

pages.get("/wishlist", (c) => renderPage(c, wishlistModule));

pages.get("/products/:category/:subcategory/:product", (c) =>
  renderPage(c, productModule, productHttpStatus),
);

pages.get("/products/:category/:subcategory", (c) =>
  renderPage(c, subcategoryModule, subcategoryHttpStatus),
);

pages.get("/products/:category", (c) => renderPage(c, categoryModule, categoryHttpStatus));

pages.get("/:collection", (c) => {
  const slug = decodeURIComponent(c.req.param("collection"));
  if (slug === "api" || slug === "img" || slug === "auth") {
    return c.notFound();
  }
  return renderPage(c, collectionModule, collectionHttpStatus);
});
