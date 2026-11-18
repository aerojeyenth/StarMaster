// TEMP: DB timing instrumentation for diagnosing slow navigations. Remove when done.
import type { Database, Statement } from "bun:sqlite";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Context, Next } from "hono";

const MIN_MS = Number(process.env.DB_LOG_MIN_MS ?? 0);

type RequestStats = { queries: number; dbMs: number };
const requestStats = new AsyncLocalStorage<RequestStats>();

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

function record(sql: string, method: string, ms: number, result: unknown) {
  const stats = requestStats.getStore();
  if (stats) {
    stats.queries += 1;
    stats.dbMs += ms;
  }
  if (ms >= MIN_MS) {
    console.log(
      `[db] ${ms.toFixed(2)}ms ${method} ${rowCount(result)} ${shortSql(sql)}`,
    );
  }
}

const TIMED_METHODS = ["get", "all", "run", "values"] as const;

function timeStatement<S extends Statement<any, any>>(stmt: S, sql: string): S {
  for (const method of TIMED_METHODS) {
    const original = (stmt as any)[method].bind(stmt);
    (stmt as any)[method] = (...args: unknown[]) => {
      const start = performance.now();
      const result = original(...args);
      record(sql, method, performance.now() - start, result);
      return result;
    };
  }
  return stmt;
}

/** Wrap db.query so every prepared statement logs its execution time. */
export function instrumentDatabase(db: Database) {
  const query = db.query.bind(db);
  db.query = ((sql: string) => timeStatement(query(sql), sql)) as typeof db.query;
}

/** Per-request summary: total time plus DB query count and time. */
export async function requestTimingMiddleware(c: Context, next: Next) {
  const stats: RequestStats = { queries: 0, dbMs: 0 };
  const start = performance.now();
  await requestStats.run(stats, next);
  const total = performance.now() - start;
  console.log(
    `[req] ${c.req.method} ${c.req.path} ${c.res.status} ${total.toFixed(1)}ms ` +
      `db=${stats.queries}q/${stats.dbMs.toFixed(2)}ms`,
  );
}
