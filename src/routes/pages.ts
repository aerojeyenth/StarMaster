import { Hono } from "hono";
import { type AppVariables, ensureTabId } from "../lib/auth";
import { renderPage } from "../lib/render-page";

export const pages = new Hono<{ Variables: AppVariables }>();

// HTML only mints/reuses tabId (cookie). No guest DB row or session write.
// Personalized (auth/cart/tabId) — never shared-cache HTML.
pages.use("*", async (c, next) => {
  ensureTabId(c);
  c.header("Cache-Control", "private, no-cache");
  await next();
});

function servePath(c: Parameters<typeof renderPage>[0], pathname: string) {
  const result = renderPage(c, pathname);
  if (!result) return c.notFound();
  const status = result.status === 404 ? 404 : 200;
  return c.html(result.document, status);
}

pages.get("/", (c) => servePath(c, c.req.path));
pages.get("/architecture", (c) => servePath(c, c.req.path));
pages.get("/order", (c) => servePath(c, c.req.path));
pages.get("/order-history", (c) => servePath(c, c.req.path));
pages.get("/products/:category/:subcategory/:product", (c) => servePath(c, c.req.path));
pages.get("/products/:category/:subcategory", (c) => servePath(c, c.req.path));
pages.get("/products/:category", (c) => servePath(c, c.req.path));
pages.get("/:collection", (c) => servePath(c, c.req.path));
