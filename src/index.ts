import { Hono } from "hono";
import { serveStatic } from "@hono/bun";
import {
  authMiddleware,
  startGuestCleanup,
  type AppVariables,
} from "./lib/auth";
import { ensureDataDirs } from "./lib/paths";
import "./db/client";
import { requestTimingMiddleware } from "./db/timing";
import { api } from "./routes/api";
import { pages } from "./routes/pages";

ensureDataDirs();
startGuestCleanup();

const app = new Hono<{ Variables: AppVariables }>();

app.use("*", requestTimingMiddleware); // TEMP: DB timing logs
app.use("*", authMiddleware);

app.use("/styles.css", serveStatic({ path: "./public/styles.css" }));
app.use("/datastar.js", serveStatic({ path: "./public/datastar.js" }));
app.use("/theme.js", serveStatic({ path: "./public/theme.js" }));
app.use("/placeholder.svg", serveStatic({ path: "./public/placeholder.svg" }));

app.route("/", api);
app.route("/", pages);

const port = Number(process.env.PORT ?? 3344);

console.log(`StarMaster listening on http://localhost:${port}`);

export default {
  port,
  fetch(req: Request, server: { timeout: (req: Request, seconds: number) => void }) {
    return app.fetch(req, { server });
  },
};
