import { Hono } from "hono";
import type { AppVariables } from "@/lib/auth";
import { checkPerfAuth, isPerfEndpointPublic, snapshot } from "@/lib/perf";

export const healthRoutes = new Hono<{ Variables: AppVariables }>();

healthRoutes.get("/healthz", (c) => c.text("ok", 200, { "Cache-Control": "no-store" }));

healthRoutes.get("/healthz/perf", (c) => {
  if (!isPerfEndpointPublic()) {
    return c.notFound();
  }
  const auth = checkPerfAuth({
    authHeader: c.req.header("Authorization"),
    queryToken: c.req.query("token"),
  });
  if (auth === "missing") {
    return c.text(
      "Unauthorized: use Authorization: Bearer <PERF_TOKEN> or /healthz/perf?token=<PERF_TOKEN>",
      401,
    );
  }
  if (auth === "invalid") {
    return c.text("Unauthorized", 401);
  }
  return c.json(snapshot(), 200, { "Cache-Control": "no-store" });
});
