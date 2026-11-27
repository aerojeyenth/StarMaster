import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { NONCE, secureHeaders } from "hono/secure-headers";
import { type AppVariables, authMiddleware, startGuestCleanup } from "./lib/auth";
import { cdnAllowedOrigins, HIGHLIGHTJS_CDN_ORIGIN } from "./lib/cdn";
import { bunCompress } from "./lib/compress";
import { imageCacheMissingCount, warmImageCacheFromDisk } from "./lib/image-transform";
import { getMinifiedStylesCss } from "./lib/minified-styles";
import { ensureDataDirs } from "./lib/paths";
import { servePrecompressed } from "./lib/precompressed";
import { isOptimizedImagePath, isStaticAssetPath } from "./lib/static-paths";
import "./db/client";
import { warmCatalogCache } from "./db/catalog-cache";
import { startWalCheckpointWorker } from "./db/checkpoint";
import { requestTimingMiddleware } from "./db/timing";
import { analyticsLive } from "./routes/analytics-live";
import { api } from "./routes/api";
import { live } from "./routes/live";
import { pages } from "./routes/pages";

async function warmImageCacheIfNeeded(): Promise<void> {
  if (process.env.WARM_IMAGE_CACHE_ON_BOOT === "false") {
    return;
  }

  const { keys, missing } = imageCacheMissingCount();
  if (keys === 0) {
    console.log("[boot] image warm skipped (no originals on disk)");
    return;
  }
  if (missing === 0 && process.env.FORCE_IMAGE_WARM !== "1") {
    console.log("[boot] image cache already complete");
    return;
  }

  console.log(`[boot] warming image cache (${missing} variants missing for ${keys} originals)`);
  const result = await warmImageCacheFromDisk((msg) => console.log(`[boot] ${msg}`));
  if (result.failed > 0) {
    console.warn(`[boot] image warm finished with ${result.failed} failed variants`);
  }
}

ensureDataDirs();
startGuestCleanup();
warmCatalogCache();
await warmImageCacheIfNeeded();
startWalCheckpointWorker();

const app = new Hono<{ Variables: AppVariables }>();

const cdnOrigins = cdnAllowedOrigins();

/** CSP for HTML/API responses; cdnjs + `hljs` TT policy only on `/architecture`. */
function documentCsp(allowHighlightJs: boolean) {
  const scriptSrc = ["'self'", "'inline-speculation-rules'", NONCE, ...cdnOrigins];
  const styleSrc = ["'self'", "'unsafe-inline'", ...cdnOrigins];
  const trustedTypes = ["datastar"];
  if (allowHighlightJs) {
    scriptSrc.push(HIGHLIGHTJS_CDN_ORIGIN);
    styleSrc.push(HIGHLIGHTJS_CDN_ORIGIN);
    trustedTypes.push("hljs");
  }
  return {
    defaultSrc: ["'self'"],
    baseUri: ["'self'"],
    connectSrc: ["'self'", ...cdnOrigins],
    fontSrc: ["'self'", ...cdnOrigins],
    formAction: ["'self'"],
    frameAncestors: ["'self'"],
    imgSrc: ["'self'", "data:", "https://*.public.blob.vercel-storage.com", ...cdnOrigins],
    objectSrc: ["'none'"],
    scriptSrc,
    styleSrc,
    trustedTypes,
    requireTrustedTypesFor: ["'script'"],
  };
}

function isLeanSecurityPath(path: string): boolean {
  return isStaticAssetPath(path) || isOptimizedImagePath(path);
}

// HTML/API need CSP nonces; cacheable bytes skip heavy document security headers.
app.use("*", async (c, next) => {
  if (isLeanSecurityPath(c.req.path)) {
    await next();
    return;
  }
  const allowHighlightJs = c.req.path === "/architecture";
  return secureHeaders({ contentSecurityPolicy: documentCsp(allowHighlightJs) })(c, next);
});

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

app.get("/datastar-persist-scroll.js", async (c) => {
  return (
    (await servePrecompressed(c, "datastar-persist-scroll.js", {
      contentType: "application/javascript; charset=utf-8",
      cacheControl: CACHE_IMMUTABLE,
    })) ?? c.notFound()
  );
});

app.get("/datastar-intl.js", async (c) => {
  return (
    (await servePrecompressed(c, "datastar-intl.js", {
      contentType: "application/javascript; charset=utf-8",
      cacheControl: CACHE_IMMUTABLE,
    })) ?? c.notFound()
  );
});

app.get("/theme.js", async (c) => {
  return (
    (await servePrecompressed(c, "theme.js", {
      contentType: "application/javascript; charset=utf-8",
      cacheControl: CACHE_DAY,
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

app.get("/datastar-rocket-48.png", async (c) => {
  const path = `${import.meta.dir}/../public/datastar-rocket-48.png`;
  const file = Bun.file(path);
  if (!(await file.exists())) return c.notFound();
  return c.body(file, 200, {
    "Content-Type": "image/png",
    "Cache-Control": CACHE_IMMUTABLE,
  });
});

const faviconOpts = {
  contentType: "image/svg+xml",
  cacheControl: CACHE_IMMUTABLE,
} as const;

app.get("/favicon.svg", async (c) => {
  return (await servePrecompressed(c, "favicon.svg", faviconOpts)) ?? c.notFound();
});

app.get("/favicon.ico", async (c) => {
  return (await servePrecompressed(c, "favicon.svg", faviconOpts)) ?? c.notFound();
});

app.get("/analytics-globe.js", async (c) => {
  return (
    (await servePrecompressed(c, "analytics-globe.js", {
      contentType: "application/javascript; charset=utf-8",
      cacheControl: CACHE_DAY,
    })) ?? c.notFound()
  );
});

app.get("/fonts/:name", async (c) => {
  const name = c.req.param("name");
  if (!/^[a-z0-9.-]+\.woff2$/i.test(name)) return c.notFound();
  const path = `${import.meta.dir}/../public/fonts/${name}`;
  const file = Bun.file(path);
  if (!(await file.exists())) return c.notFound();
  return c.body(file, 200, {
    "Content-Type": "font/woff2",
    "Cache-Control": CACHE_IMMUTABLE,
    /** CDN-hosted `styles.css` still references these URLs via `APP_ORIGIN`. */
    "Access-Control-Allow-Origin": "*",
  });
});

app.get("/vendor/cobe.mjs", async (c) => {
  const path = `${import.meta.dir}/../public/vendor/cobe.mjs`;
  const file = Bun.file(path);
  if (!(await file.exists())) return c.notFound();
  return c.body(file, 200, {
    "Content-Type": "application/javascript; charset=utf-8",
    "Cache-Control": CACHE_IMMUTABLE,
  });
});

app.route("/", api);
app.route("/", live);
app.route("/", analyticsLive);
app.route("/", pages);

const port = Number(process.env.PORT ?? 3344);
/** Idle HTTP connection lifetime (seconds); SSE disables per-request timeout separately. */
const idleTimeout = Number(process.env.HTTP_IDLE_TIMEOUT_SECONDS ?? 120);

console.log(`StarMaster listening on http://localhost:${port}`);

export default {
  port,
  idleTimeout,
  fetch(req: Request, server: { timeout: (req: Request, seconds: number) => void }) {
    return app.fetch(req, { server });
  },
};
