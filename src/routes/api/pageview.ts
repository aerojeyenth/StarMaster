import { Hono } from "hono";
import { incrementPageViews } from "@/lib/analytics";
import type { AppVariables } from "@/lib/auth";

export const pageviewRoutes = new Hono<{ Variables: AppVariables }>();

/** Record a view for a document that was prefetched and then actually shown. */
pageviewRoutes.post("/api/pageview", (c) => {
  incrementPageViews();
  return c.body(null, 204);
});
