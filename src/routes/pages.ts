import { Hono } from "hono";
import { layout } from "../components/layout/document";
import type { AppVariables } from "../lib/auth";
import { ensureTabId } from "../lib/auth";
import { layoutOptsForPath } from "../lib/star-nav";

export const pages = new Hono<{ Variables: AppVariables }>();

pages.use("*", async (c, next) => {
  ensureTabId(c);
  c.header("Cache-Control", "private, no-cache");
  await next();
});

function renderPath(c: Parameters<typeof layoutOptsForPath>[0], path: string) {
  const resolved = layoutOptsForPath(c, path);
  if (!resolved.ok) {
    return c.notFound();
  }
  return c.html(layout(resolved.opts), resolved.status);
}

pages.get("/", (c) => renderPath(c, "/"));

pages.get("/architecture", (c) => renderPath(c, "/architecture"));

pages.get("/order", (c) => renderPath(c, "/order"));

pages.get("/order-history", (c) => renderPath(c, "/order-history"));

pages.get("/products/:category/:subcategory/:product", (c) => {
  const category = encodeURIComponent(c.req.param("category"));
  const subcategory = encodeURIComponent(c.req.param("subcategory"));
  const product = encodeURIComponent(c.req.param("product"));
  return renderPath(c, `/products/${category}/${subcategory}/${product}`);
});

pages.get("/products/:category/:subcategory", (c) => {
  const category = encodeURIComponent(c.req.param("category"));
  const subcategory = encodeURIComponent(c.req.param("subcategory"));
  return renderPath(c, `/products/${category}/${subcategory}`);
});

pages.get("/products/:category", (c) => {
  const category = encodeURIComponent(c.req.param("category"));
  return renderPath(c, `/products/${category}`);
});

pages.get("/:collection", (c) => {
  const slug = c.req.param("collection");
  return renderPath(c, `/${slug}`);
});
