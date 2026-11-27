import { Hono } from "hono";
import { bootApplication } from "@/app/boot";
import { registerAppMiddleware } from "@/app/middleware";
import { registerStaticAssets } from "@/app/static-assets";
import type { AppVariables } from "@/lib/auth";
import { analyticsLive } from "@/routes/analytics-live";
import { api } from "@/routes/api";
import { live } from "@/routes/live";
import { pages } from "@/routes/pages";

await bootApplication();

const app = new Hono<{ Variables: AppVariables }>();

registerAppMiddleware(app);
registerStaticAssets(app);

app.route("/", api);
app.route("/", live);
app.route("/", analyticsLive);
app.route("/", pages);

const port = Number(process.env.PORT ?? 3344);
const idleTimeout = Number(process.env.HTTP_IDLE_TIMEOUT_SECONDS ?? 120);

console.log(`StarMaster listening on http://localhost:${port}`);

export default {
  port,
  idleTimeout,
  fetch(req: Request, server: { timeout: (req: Request, seconds: number) => void }) {
    return app.fetch(req, { server });
  },
};
