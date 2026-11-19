import type { Context, Next } from "hono";

type Bucket = { count: number; resetAt: number };

/**
 * Simple in-memory sliding-window rate limiter keyed by client IP.
 * Suitable for single-process Bun; not shared across replicas.
 */
export function createRateLimiter(opts: {
  windowMs: number;
  limit: number;
  message?: string;
  /** Return a custom limited response; `null` falls back to plain text. */
  onLimit?: (c: Context) => Response | Promise<Response | null> | null;
}) {
  const buckets = new Map<string, Bucket>();
  const message = opts.message ?? "Too many requests. Please try again later.";

  // Opportunistic cleanup to avoid unbounded growth.
  const sweep = () => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  };

  return async (c: Context, next: Next) => {
    if (buckets.size > 10_000) sweep();

    const forwarded = c.req.header("x-forwarded-for");
    const ip =
      (forwarded ? forwarded.split(",")[0]?.trim() : "") || c.req.header("x-real-ip") || "unknown";

    const now = Date.now();
    let bucket = buckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + opts.windowMs };
      buckets.set(ip, bucket);
    }

    bucket.count += 1;
    if (bucket.count > opts.limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      c.header("Retry-After", String(retryAfter));
      const custom = opts.onLimit ? await opts.onLimit(c) : null;
      if (custom) return custom;
      return c.text(message, 429);
    }

    await next();
  };
}
