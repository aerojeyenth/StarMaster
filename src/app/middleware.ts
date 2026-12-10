import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { NONCE, secureHeaders } from "hono/secure-headers";
import { requestTimingMiddleware } from "@/db/timing";
import { type AppVariables, authMiddleware } from "@/lib/auth";
import {
  cdnAllowedOrigins,
  HIGHLIGHTJS_CDN_ORIGIN,
  UMAMI_GATEWAY_ORIGIN,
  UMAMI_ORIGIN,
  umamiAnalyticsEnabled,
} from "@/lib/cdn";
import { bunCompress } from "@/lib/compress";
import { isOptimizedImagePath, isStaticAssetPath } from "@/lib/static-paths";

function documentCsp(allowHighlightJs: boolean) {
  const cdnOrigins = cdnAllowedOrigins();
  const umamiOrigins = umamiAnalyticsEnabled() ? [UMAMI_ORIGIN, UMAMI_GATEWAY_ORIGIN] : [];
  const scriptSrc = ["'self'", "'inline-speculation-rules'", NONCE, ...umamiOrigins, ...cdnOrigins];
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
    connectSrc: ["'self'", ...umamiOrigins, ...cdnOrigins],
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

export function registerAppMiddleware(app: Hono<{ Variables: AppVariables }>): void {
  const isLeanSecurityPath = (path: string) =>
    isStaticAssetPath(path) || isOptimizedImagePath(path);

  app.use("*", async (c, next) => {
    if (isLeanSecurityPath(c.req.path)) {
      await next();
      return;
    }
    const allowHighlightJs = c.req.path === "/architecture";
    return secureHeaders({ contentSecurityPolicy: documentCsp(allowHighlightJs) })(c, next);
  });

  app.use("*", bunCompress({ threshold: 1024 }));

  app.use(
    "*",
    bodyLimit({
      maxSize: 64 * 1024,
      onError: (c) => c.text("Request body too large", 413),
    }),
  );

  const appOrigins = configuredOrigins(process.env.APP_ORIGIN ?? "");
  app.use("*", appOrigins.length > 0 ? csrf({ origin: appOrigins }) : csrf());

  app.use("*", requestTimingMiddleware);
  app.use("*", authMiddleware);
}
