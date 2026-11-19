import { serveStatic } from "@hono/bun";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { NONCE, secureHeaders } from "hono/secure-headers";
import { type AppVariables, authMiddleware, startGuestCleanup } from "./lib/auth";
import { bunCompress } from "./lib/compress";
import { getMinifiedStylesCss } from "./lib/minified-styles";
import { ensureDataDirs } from "./lib/paths";
import "./db/client";
import { warmCatalogCache } from "./db/catalog-cache";
import { startWalCheckpointWorker } from "./db/checkpoint";
import { requestTimingMiddleware } from "./db/timing";
import { api } from "./routes/api";
import { pages } from "./routes/pages";

ensureDataDirs();
startGuestCleanup();
warmCatalogCache();
startWalCheckpointWorker();

const app = new Hono<{ Variables: AppVariables }>();

app.use(
  "*",
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
      imgSrc: ["'self'", "data:", "https://*.public.blob.vercel-storage.com"],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'", NONCE],
      styleSrc: ["'self'", "'unsafe-inline'"],
      trustedTypes: ["datastar"],
      requireTrustedTypesFor: ["'script'"],
    },
  }),
);

// After handlers: br → zstd → gzip for HTML/CSS/JS. Skips SSE + WebP.
app.use("*", bunCompress({ threshold: 1024 }));

app.use(
  "*",
  bodyLimit({
    maxSize: 64 * 1024,
    onError: (c) => c.text("Request body too large", 413),
  }),
);

function configuredOrigins(raw: string): string[] {
  const origins: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim().replace(/\/+$/, "");
    if (!trimmed) continue;
    try {
      origins.push(new URL(trimmed).origin);
    } catch {
      origins.push(trimmed);
    }
  }
  return origins;
}

const appOrigins = configuredOrigins(process.env.APP_ORIGIN ?? "");

app.use("*", appOrigins.length > 0 ? csrf({ origin: appOrigins }) : csrf());

app.use("*", requestTimingMiddleware);

app.use("*", authMiddleware);

const CACHE_DAY = "public, max-age=86400, stale-while-revalidate=604800";
const CACHE_IMMUTABLE = "public, max-age=31536000, immutable";

app.get("/styles.css", async (c) => {
  const { body, etag } = await getMinifiedStylesCss();
  c.header("Content-Type", "text/css; charset=utf-8");
  // Short cache + revalidate so CSS edits show up without fingerprinting.
  c.header("Cache-Control", "public, max-age=60, must-revalidate");
  c.header("ETag", etag);
  return c.body(body);
});
app.use(
  "/datastar.js",
  serveStatic({
    path: "./public/datastar.js",
    onFound: (_path, c) => {
      c.header("Cache-Control", CACHE_IMMUTABLE);
    },
  }),
);
app.use(
  "/theme.js",
  serveStatic({
    path: "./public/theme.js",
    onFound: (_path, c) => {
      c.header("Cache-Control", CACHE_DAY);
    },
  }),
);
app.use(
  "/popover.min.js",
  serveStatic({
    path: "./public/popover.min.js",
    onFound: (_path, c) => {
      c.header("Cache-Control", CACHE_IMMUTABLE);
    },
  }),
);
app.use(
  "/placeholder.svg",
  serveStatic({
    path: "./public/placeholder.svg",
    onFound: (_path, c) => {
      c.header("Cache-Control", CACHE_IMMUTABLE);
    },
  }),
);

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
