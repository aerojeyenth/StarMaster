import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { NONCE, secureHeaders } from "hono/secure-headers";
import { type AppVariables, authMiddleware, startGuestCleanup } from "./lib/auth";
import { bunCompress } from "./lib/compress";
import { getMinifiedStylesCss } from "./lib/minified-styles";
import { ensureDataDirs } from "./lib/paths";
import { servePrecompressed } from "./lib/precompressed";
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
void getMinifiedStylesCss().then(() => {
  console.log("[boot] styles cache warm");
});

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
  const res = await servePrecompressed(c, "styles.css", {
    contentType: "text/css; charset=utf-8",
    cacheControl: "public, max-age=60, must-revalidate",
    etag,
    rawBody: body,
  });
  return res ?? c.notFound();
});

app.get("/datastar.js", async (c) => {
  return (
    (await servePrecompressed(c, "datastar.js", {
      contentType: "application/javascript; charset=utf-8",
      cacheControl: CACHE_IMMUTABLE,
    })) ?? c.notFound()
  );
});

app.get("/theme.js", async (c) => {
  const raw = new Uint8Array(await Bun.file(`${import.meta.dir}/../public/theme.js`).arrayBuffer());
  return (
    (await servePrecompressed(c, "theme.js", {
      contentType: "application/javascript; charset=utf-8",
      cacheControl: "public, max-age=60, must-revalidate",
      rawBody: raw,
    })) ?? c.notFound()
  );
});

app.get("/popover.min.js", async (c) => {
  return (
    (await servePrecompressed(c, "popover.min.js", {
      contentType: "application/javascript; charset=utf-8",
      cacheControl: CACHE_IMMUTABLE,
    })) ?? c.notFound()
  );
});

app.get("/placeholder.svg", async (c) => {
  return (
    (await servePrecompressed(c, "placeholder.svg", {
      contentType: "image/svg+xml",
      cacheControl: CACHE_IMMUTABLE,
    })) ?? c.notFound()
  );
});

app.get("/sse-router.js", async (c) => {
  return (
    (await servePrecompressed(c, "sse-router.js", {
      contentType: "application/javascript; charset=utf-8",
      cacheControl: CACHE_DAY,
    })) ?? c.notFound()
  );
});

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
