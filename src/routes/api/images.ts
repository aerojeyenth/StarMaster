import { Hono } from "hono";
import type { AppVariables } from "@/lib/auth";
import { serveOptimizedImage } from "@/lib/images";

export const imageRoutes = new Hono<{ Variables: AppVariables }>();

imageRoutes.get("/img/:key", async (c) => {
  return serveOptimizedImage(c.req.param("key"), c.req.query("w"), c.req.query("q"));
});
