import type { Database, Statement } from "bun:sqlite";
import type { Context, Next } from "hono";
import { incrementPageViews } from "../lib/analytics";
import {
  isLongLivedSsePath,
  PERF_SLOW_MS,
  type PerfMetric,
  type RequestPerfStats,
  record,
  requestPerf,
} from "../lib/perf";
import { isOptimizedImagePath, isStaticAssetPath } from "../lib/static-paths";

function shortSql(sql: string): string {
  const flat = sql.replace(/\s+/g, " ").trim();
  return flat.length > 90 ? `${flat.slice(0, 90)}…` : flat;
}

function rowCount(result: unknown): string {
  if (Array.isArray(result)) return `rows=${result.length}`;
  if (result && typeof result === "object" && "changes" in result) {
    return `changes=${(result as { changes: number }).changes}`;
  }
  return result == null ? "rows=0" : "rows=1";
}

function recordQuery(sql: string, method: string, ms: number, result: unknown) {
  const stats = requestPerf.getStore();
  if (stats) {
    stats.queries += 1;
    stats.dbMs += ms;
  }
  record(
    "db.query",
    ms,
    {
      method,
      rows: rowCount(result),
      route: stats?.route,
      sql: shortSql(sql),
    },
    "db",
  );
}

const TIMED_METHODS = ["get", "all", "run", "values"] as const;

function timeStatement<S extends Statement<any, any>>(stmt: S, sql: string): S {
  for (const method of TIMED_METHODS) {
    const original = (stmt as any)[method].bind(stmt);
    (stmt as any)[method] = (...args: unknown[]) => {
      const start = performance.now();
      const result = original(...args);
      recordQuery(sql, method, performance.now() - start, result);
      return result;
    };
  }
  return stmt;
}

/** Wrap db.query so every prepared statement is timed. */
export function instrumentDatabase(db: Database) {
  const query = db.query.bind(db);
  db.query = ((sql: string) => timeStatement(query(sql), sql)) as typeof db.query;
}

function contentType(c: Context): string {
  return c.res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
}

/** Per-request timing, Server-Timing on HTML, SSE-safe http metrics. */
export async function requestTimingMiddleware(c: Context, next: Next) {
  const route = `${c.req.method} ${c.req.path}`;
  const skipHttpTiming = isLongLivedSsePath(c.req.path);

  // Long-lived SSE must not hold AsyncLocalStorage open (Bun sticky timers / mis-attribution).
  if (skipHttpTiming) {
    await next();
    return;
  }

  const stats: RequestPerfStats = {
    queries: 0,
    dbMs: 0,
    route,
    skipHttpTiming,
  };
  const start = performance.now();

  await requestPerf.run(stats, async () => {
    await next();
  });

  const total = performance.now() - start;
  const ct = contentType(c);
  const isHtml = ct === "text/html";
  let metric: PerfMetric;
  let slowKind: "page" | "api" | "static" | "image";
  if (isHtml) {
    metric = "http.page";
    slowKind = "page";
  } else if (isOptimizedImagePath(c.req.path)) {
    metric = "http.image";
    slowKind = "image";
  } else if (isStaticAssetPath(c.req.path)) {
    metric = "http.static";
    slowKind = "static";
  } else {
    metric = "http.api";
    slowKind = "api";
  }

  record(
    metric,
    total,
    {
      route,
      status: c.res.status,
      db_ms: stats.dbMs.toFixed(2),
      queries: stats.queries,
    },
    slowKind,
  );

  if (isHtml) {
    const existing = c.res.headers.get("Server-Timing");
    const timing = `total;dur=${total.toFixed(1)}, db;dur=${stats.dbMs.toFixed(1)}, queries;desc="${stats.queries}"`;
    c.header("Server-Timing", existing ? `${existing}, ${timing}` : timing);
    if (c.res.status >= 200 && c.res.status < 300 && c.req.path !== "/analytics") {
      incrementPageViews();
    }
  }
}

// Re-export for tests / callers that read the slow threshold.
export const timingSlowMs = PERF_SLOW_MS;
