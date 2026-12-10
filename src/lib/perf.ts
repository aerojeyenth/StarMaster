import { AsyncLocalStorage } from "node:async_hooks";

export type PerfMetric =
  | "db.query"
  | "http.page"
  | "http.api"
  | "http.static"
  | "http.image"
  | "sse.initial"
  | "sse.oneshot";

export type PercentileSummary = {
  n: number;
  min: number;
  max: number;
  p50: number;
  p90: number;
  p99: number;
  /** 99.9th percentile */
  p999: number;
};

export const REQUEST_ID_HEADER = "X-Request-Id";

export type RequestPerfStats = {
  requestId: string;
  queries: number;
  dbMs: number;
  route: string;
  skipHttpTiming: boolean;
};

export function mintRequestId(): string {
  return crypto.randomUUID();
}

export const PERF_SLOW_MS = Number(process.env.PERF_SLOW_MS ?? 100);
export const PERF_SAMPLE_MAX = Math.max(1, Number(process.env.PERF_SAMPLE_MAX ?? 500_000));
const SUMMARY_INTERVAL_MS = Number(process.env.PERF_SUMMARY_INTERVAL_MS ?? 0);

const METRIC_KEYS: PerfMetric[] = [
  "db.query",
  "http.page",
  "http.api",
  "http.static",
  "http.image",
  "sse.initial",
  "sse.oneshot",
];

const reservoirs = new Map<PerfMetric, number[]>();
for (const key of METRIC_KEYS) {
  reservoirs.set(key, []);
}

export const requestPerf = new AsyncLocalStorage<RequestPerfStats>();

function pushSample(metric: PerfMetric, ms: number) {
  const bucket = reservoirs.get(metric);
  if (!bucket) return;
  bucket.push(ms);
  if (bucket.length > PERF_SAMPLE_MAX) {
    bucket.splice(0, bucket.length - PERF_SAMPLE_MAX);
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  const lo = sorted[low] ?? sorted[sorted.length - 1] ?? 0;
  const hi = sorted[high] ?? lo;
  if (low === high) return roundMs(lo);
  const weight = rank - low;
  return roundMs(lo * (1 - weight) + hi * weight);
}

function roundMs(n: number): number {
  return Math.round(n * 100) / 100;
}

export function percentiles(metric: PerfMetric): PercentileSummary {
  const samples = (reservoirs.get(metric) ?? []).toSorted((a, b) => a - b);
  return {
    n: samples.length,
    min: samples.length ? roundMs(samples[0]!) : 0,
    max: samples.length ? roundMs(samples[samples.length - 1]!) : 0,
    p50: percentile(samples, 50),
    p90: percentile(samples, 90),
    p99: percentile(samples, 99),
    p999: percentile(samples, 99.9),
  };
}

export function snapshot(): Record<PerfMetric, PercentileSummary> {
  const out = {} as Record<PerfMetric, PercentileSummary>;
  for (const key of METRIC_KEYS) {
    out[key] = percentiles(key);
  }
  return out;
}

function formatLabels(labels: Record<string, string | number | undefined> | undefined): string {
  if (!labels) return "";
  const parts: string[] = [];
  for (const [k, v] of Object.entries(labels)) {
    if (v === undefined) continue;
    parts.push(`${k}=${v}`);
  }
  return parts.length ? ` ${parts.join(" ")}` : "";
}

export type SlowLogKind =
  | "db"
  | "page"
  | "api"
  | "static"
  | "image"
  | "sse:initial"
  | "sse:oneshot";

function slowLogLabels(
  labels: Record<string, string | number | undefined> | undefined,
): Record<string, string | number | undefined> | undefined {
  const reqId = requestPerf.getStore()?.requestId;
  if (!reqId) return labels;
  return { req_id: reqId, ...labels };
}

export function record(
  metric: PerfMetric,
  durationMs: number,
  labels?: Record<string, string | number | undefined>,
  slowKind?: SlowLogKind,
) {
  pushSample(metric, durationMs);
  if (durationMs < PERF_SLOW_MS || !slowKind) return;
  console.log(`[slow:${slowKind}] ${durationMs.toFixed(2)}ms${formatLabels(slowLogLabels(labels))}`);
}

function logPerfSummary() {
  const parts = METRIC_KEYS.map((k) => {
    const p = percentiles(k);
    if (p.n === 0) return `${k}:n=0`;
    return `${k}:n=${p.n} min=${p.min} max=${p.max} p50=${p.p50} p90=${p.p90} p99=${p.p99} p999=${p.p999}`;
  });
  console.log(`[perf:summary] ${parts.join(" | ")}`);
}

if (SUMMARY_INTERVAL_MS > 0) {
  setInterval(logPerfSummary, SUMMARY_INTERVAL_MS).unref();
}

export type PerfAuthInput = {
  authHeader?: string;
  queryToken?: string;
};

export type PerfAuthResult = "open" | "ok" | "missing" | "invalid";

function bearerToken(authHeader: string | undefined): string | undefined {
  if (!authHeader?.startsWith("Bearer ")) return undefined;
  const value = authHeader.slice("Bearer ".length).trim();
  return value.length > 0 ? value : undefined;
}

/** When PERF_TOKEN is set, require at least one of Bearer auth or `?token=`. */
export function checkPerfAuth(input: PerfAuthInput): PerfAuthResult {
  const expected = process.env.PERF_TOKEN?.trim();
  if (!expected) return "open";

  const fromQuery = input.queryToken?.trim();
  const fromHeader = bearerToken(input.authHeader);
  const hasQuery = fromQuery !== undefined && fromQuery.length > 0;
  const hasHeader = fromHeader !== undefined;

  if (!hasQuery && !hasHeader) return "missing";
  if (fromQuery === expected || fromHeader === expected) return "ok";
  return "invalid";
}

/** Whether `/healthz/perf` is registered (hidden in production without PERF_TOKEN). */
export function isPerfEndpointPublic(): boolean {
  const isProd = process.env.NODE_ENV === "production";
  const token = process.env.PERF_TOKEN?.trim();
  if (isProd && !token) return false;
  return true;
}

/** Long-lived cart SSE: middleware must not wait on wall time for http.page. */
export function isLongLivedSsePath(path: string): boolean {
  return path === "/live" || path === "/analytics/stream";
}
