import type { Hono } from "hono";
import type { AppVariables } from "@/lib/auth";
import { getMinifiedStylesCss, MINIFIED_STYLESHEETS } from "@/lib/minified-styles";
import { type PrecompressedAssetKey, servePrecompressed } from "@/lib/precompressed";

const CACHE_DAY = "public, max-age=86400, stale-while-revalidate=604800";
const CACHE_IMMUTABLE = "public, max-age=31536000, immutable";
const CACHE_STYLES = "public, max-age=60, must-revalidate";

const PRECOMPRESSED_SCRIPTS: { path: PrecompressedAssetKey; cacheControl: string }[] = [
  { path: "datastar.js", cacheControl: CACHE_IMMUTABLE },
  { path: "datastar-persist-scroll.js", cacheControl: CACHE_IMMUTABLE },
  { path: "datastar-intl.js", cacheControl: CACHE_IMMUTABLE },
  { path: "theme.js", cacheControl: CACHE_DAY },
  { path: "mousedown-nav.js", cacheControl: CACHE_DAY },
  { path: "popover.min.js", cacheControl: CACHE_IMMUTABLE },
  { path: "analytics-globe.js", cacheControl: CACHE_DAY },
];

const publicDir = `${import.meta.dir}/../../public`;

export function registerStaticAssets(app: Hono<{ Variables: AppVariables }>): void {
  for (const stylesheet of MINIFIED_STYLESHEETS) {
    app.get(`/${stylesheet}`, async (c) => {
      const { body, etag } = await getMinifiedStylesCss(stylesheet);
      const res = await servePrecompressed(c, stylesheet, {
        contentType: "text/css; charset=utf-8",
        cacheControl: CACHE_STYLES,
        etag,
        rawBody: body,
      });
      return res ?? c.notFound();
    });
  }

  for (const { path, cacheControl } of PRECOMPRESSED_SCRIPTS) {
    app.get(`/${path}`, async (c) => {
      return (
        (await servePrecompressed(c, path, {
          contentType: "application/javascript; charset=utf-8",
          cacheControl,
        })) ?? c.notFound()
      );
    });
  }

  app.get("/placeholder.svg", async (c) => {
    return (
      (await servePrecompressed(c, "placeholder.svg", {
        contentType: "image/svg+xml",
        cacheControl: CACHE_IMMUTABLE,
      })) ?? c.notFound()
    );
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

  app.get("/datastar-rocket-48.png", async (c) => {
    const file = Bun.file(`${publicDir}/datastar-rocket-48.png`);
    if (!(await file.exists())) return c.notFound();
    return c.body(file, 200, {
      "Content-Type": "image/png",
      "Cache-Control": CACHE_IMMUTABLE,
    });
  });

  /** Site-wide Open Graph / Twitter card image — always from the app origin, not CDN. */
  app.get("/og.png", async (c) => {
    const file = Bun.file(`${publicDir}/og.png`);
    if (!(await file.exists())) return c.notFound();
    return c.body(file, 200, {
      "Content-Type": "image/png",
      "Cache-Control": CACHE_DAY,
    });
  });

  app.get("/apple-touch-icon.png", async (c) => {
    const file = Bun.file(`${publicDir}/apple-touch-icon.png`);
    if (!(await file.exists())) return c.notFound();
    return c.body(file, 200, {
      "Content-Type": "image/png",
      "Cache-Control": CACHE_IMMUTABLE,
    });
  });

  app.get("/site.webmanifest", async (c) => {
    const file = Bun.file(`${publicDir}/site.webmanifest`);
    if (!(await file.exists())) return c.notFound();
    return c.body(file, 200, {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": CACHE_DAY,
    });
  });

  app.get("/fonts/:name", async (c) => {
    const name = c.req.param("name");
    if (!/^[a-z0-9.-]+\.woff2$/i.test(name)) return c.notFound();
    const file = Bun.file(`${publicDir}/fonts/${name}`);
    if (!(await file.exists())) return c.notFound();
    return c.body(file, 200, {
      "Content-Type": "font/woff2",
      "Cache-Control": CACHE_IMMUTABLE,
      "Access-Control-Allow-Origin": "*",
    });
  });

  app.get("/vendor/cobe.mjs", async (c) => {
    const file = Bun.file(`${publicDir}/vendor/cobe.mjs`);
    if (!(await file.exists())) return c.notFound();
    return c.body(file, 200, {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": CACHE_IMMUTABLE,
    });
  });

  app.get("/wishlist-board.js", async (c) => {
    const file = Bun.file(`${publicDir}/wishlist-board.js`);
    if (!(await file.exists())) return c.notFound();
    return c.body(file, 200, {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": CACHE_DAY,
    });
  });

  app.get("/vendor/sortable.min.js", async (c) => {
    const file = Bun.file(`${publicDir}/vendor/sortable.min.js`);
    if (!(await file.exists())) return c.notFound();
    return c.body(file, 200, {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": CACHE_IMMUTABLE,
    });
  });
}
