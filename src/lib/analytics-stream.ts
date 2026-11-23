import type { Context } from "hono";
import { type SSEStreamingApi, streamSSE } from "hono/streaming";
import {
  buildDashboardPayload,
  type DashboardPayload,
  type LiveBusStats,
} from "./analytics";
import { liveBus, writePatch, writeSignals } from "./datastar";
import { escapeHtml } from "./html";
import type { PerfMetric } from "./perf";

const TICK_MS = Number(process.env.ANALYTICS_STREAM_INTERVAL_MS ?? 2000);
const SPARK_W = 240;
const SPARK_H = 48;

type BunServer = {
  timeout?: (req: Request, seconds: number) => void;
};

class AnalyticsStreamHub {
  private readonly clients = new Set<SSEStreamingApi>();
  private ticker: ReturnType<typeof setInterval> | null = null;

  clientCount(): number {
    return this.clients.size;
  }

  private ensureTicker() {
    if (this.ticker) return;
    this.ticker = setInterval(() => {
      void this.broadcastTick();
    }, TICK_MS);
    this.ticker.unref();
  }

  private stopTickerIfEmpty() {
    if (this.clients.size > 0 || !this.ticker) return;
    clearInterval(this.ticker);
    this.ticker = null;
  }

  private async broadcastTick() {
    if (this.clients.size === 0) return;

    const payload = buildDashboardPayload(dashboardLiveStats());
    const signals = dashboardSignals(payload);
    const patches = [
      ...kpiPatches(payload),
      ...sparklinePatches(payload),
      ...perfTablePatches(payload),
      ...viewerListPatch(payload),
    ];

    for (const stream of [...this.clients]) {
      try {
        await writeSignals(stream, signals);
        for (const patch of patches) {
          await writePatch(stream, patch);
        }
      } catch {
        this.clients.delete(stream);
      }
    }
    this.stopTickerIfEmpty();
  }

  attach(stream: SSEStreamingApi) {
    this.clients.add(stream);
    this.ensureTicker();
    return () => {
      this.clients.delete(stream);
      this.stopTickerIfEmpty();
    };
  }

  async sendInitial(stream: SSEStreamingApi) {
    const payload = buildDashboardPayload(dashboardLiveStats());
    await writeSignals(stream, dashboardSignals(payload));
    for (const patch of [
      ...kpiPatches(payload),
      ...sparklinePatches(payload),
      ...perfTablePatches(payload),
      ...viewerListPatch(payload),
    ]) {
      await writePatch(stream, patch);
    }
  }
}

export const analyticsStreamHub = new AnalyticsStreamHub();

function dashboardLiveStats(): LiveBusStats {
  const cart = liveBus.stats();
  return {
    sseConnections: cart.sseConnections,
    distinctPrincipals: cart.distinctPrincipals,
    analyticsStreamClients: analyticsStreamHub.clientCount(),
  };
}

/** Read current dashboard metrics for HTML SSR without appending a trend sample. */
export function snapshotDashboardForSsr(): DashboardPayload {
  return buildDashboardPayload(dashboardLiveStats(), { recordSample: false });
}

export function renderSparklineCards(payload: DashboardPayload): string[] {
  return sparklinePatches(payload);
}

function dashboardSignals(
  payload: ReturnType<typeof buildDashboardPayload>,
): Record<string, unknown> {
  return {
    analytics_page_views: payload.lifetimePageViews,
    analytics_registered_users: payload.registeredUserCount,
    analytics_active_viewers: payload.activeViewerCount,
    analytics_process_cpu: payload.processCpuPercent,
    analytics_rss_mb: payload.memory.rssMb,
    analytics_heap_mb: payload.memory.heapUsedMb,
    analytics_cart_sse: payload.live.sseConnections,
    analytics_stream_clients: payload.live.analyticsStreamClients,
    analytics_viewers_json: JSON.stringify(payload.viewers),
  };
}

function sparklinePath(values: number[], width: number, height: number): string {
  if (values.length === 0) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const points = values.map((v, i) => {
    const x = i * step;
    const y = height - ((v - min) / range) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return points.join(" ");
}

function sparklineAreaPath(values: number[], width: number, height: number): string {
  const pts = sparklinePath(values, width, height);
  if (!pts) return "";
  const linePath = pts
    .split(" ")
    .map((pair, index) => (index === 0 ? `M ${pair}` : `L ${pair}`))
    .join(" ");
  const lastX = values.length > 1 ? width : 0;
  return `${linePath} L ${lastX},${height} L 0,${height} Z`;
}

function sparklineSvg(id: string, title: string, values: number[], unit: string): string {
  const pts = sparklinePath(values, SPARK_W, SPARK_H);
  const area = sparklineAreaPath(values, SPARK_W, SPARK_H);
  const last = values.length ? values[values.length - 1]! : 0;
  const gradId = `analytics-spark-grad-${id}`;
  return `<div id="${id}" class="analytics-chart-card" role="img" aria-label="${escapeHtml(title)}">
  <div class="analytics-chart-head">
    <span class="analytics-chart-label">${escapeHtml(title)}</span>
    <span class="analytics-chart-value">${last}${escapeHtml(unit)}</span>
  </div>
  <div class="analytics-chart-canvas">
  <svg class="analytics-chart-svg" viewBox="0 0 ${SPARK_W} ${SPARK_H}" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--accent1)" stop-opacity="0.35" />
        <stop offset="100%" stop-color="var(--accent1)" stop-opacity="0" />
      </linearGradient>
    </defs>
    ${area ? `<path class="analytics-chart-area" fill="url(#${gradId})" d="${area}" />` : ""}
    <polyline class="analytics-chart-line" fill="none" points="${pts}" />
  </svg>
  </div>
</div>`;
}

function loadKpiHtml(loadAvg: number[]): string {
  const windows = ["1m", "5m", "15m"] as const;
  const items = loadAvg
    .map((n, i) => {
      const win = windows[i] ?? `${i + 1}`;
      return `<div class="analytics-load-item"><span class="analytics-load-window">${win}</span><span class="analytics-load-val">${n.toFixed(2)}</span></div>`;
    })
    .join("");
  return `<div id="analytics-kpi-load" class="analytics-load-triple" role="group" aria-label="Load average over 1, 5, and 15 minutes">${items}</div>`;
}

function kpiPatches(payload: ReturnType<typeof buildDashboardPayload>): string[] {
  const mem = payload.memory;
  return [
    `<p id="analytics-kpi-viewers" class="analytics-metric-value">${payload.activeViewerCount}</p>`,
    `<p id="analytics-kpi-pageviews" class="analytics-metric-value">${payload.lifetimePageViews.toLocaleString()}</p>`,
    `<p id="analytics-kpi-registered" class="analytics-metric-value">${payload.registeredUserCount.toLocaleString()}</p>`,
    `<p id="analytics-kpi-cpu" class="analytics-metric-value">${payload.processCpuPercent}<span class="analytics-metric-unit">%</span></p>`,
    `<p id="analytics-kpi-rss" class="analytics-metric-value">${mem.rssMb}<span class="analytics-metric-unit"> MB</span></p>`,
    `<p id="analytics-kpi-sse" class="analytics-metric-value">${payload.live.sseConnections + payload.live.analyticsStreamClients}</p>`,
    loadKpiHtml(payload.loadAvg),
  ];
}

function sparklinePatches(payload: ReturnType<typeof buildDashboardPayload>): string[] {
  return [
    sparklineSvg("analytics-sparkline-page", "HTTP page p50", payload.series.httpPageP50, " ms"),
    sparklineSvg("analytics-sparkline-rss", "Process RSS", payload.series.rssMb, " MB"),
    sparklineSvg("analytics-sparkline-sse", "SSE connections", payload.series.sseConnections, ""),
  ];
}

const PERF_ROWS: { key: PerfMetric; label: string }[] = [
  { key: "http.page", label: "Page HTML" },
  { key: "http.api", label: "API" },
  { key: "http.static", label: "Static" },
  { key: "http.image", label: "Images" },
  { key: "db.query", label: "DB query" },
  { key: "sse.initial", label: "SSE initial" },
];

function perfTablePatches(payload: ReturnType<typeof buildDashboardPayload>): string[] {
  const rows = PERF_ROWS.map(({ key, label }) => {
    const p = payload.perf[key];
    return `<tr>
        <th scope="row">${escapeHtml(label)}</th>
        <td>${p.n}</td>
        <td>${p.p50}</td>
        <td>${p.p90}</td>
        <td>${p.p99}</td>
      </tr>`;
  }).join("");
  return [
    `<div id="analytics-perf-table-wrap" class="analytics-perf-wrap">
      <table class="analytics-perf-table">
        <caption class="visually-hidden">In-process latency percentiles</caption>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            <th scope="col">n</th>
            <th scope="col">p50</th>
            <th scope="col">p90</th>
            <th scope="col">p99</th>
          </tr>
        </thead>
        <tbody id="analytics-perf-tbody">${rows}</tbody>
      </table>
    </div>`,
  ];
}

function viewerListPatch(payload: ReturnType<typeof buildDashboardPayload>): string[] {
  const items =
    payload.viewers.length === 0
      ? `<li class="analytics-viewer-empty">No recent HTML pageviews in the last 45s</li>`
      : payload.viewers
          .map(
            (v) =>
              `<li class="analytics-viewer-row">
              <span class="analytics-viewer-label">${escapeHtml(v.label)}</span>
              <span class="analytics-viewer-tab">${escapeHtml(v.tabId.slice(0, 8))}…</span></li>`,
          )
          .join("");
  return [
    `<ul id="analytics-viewer-list" class="analytics-viewer-list analytics-viewer-list--playground">${items}</ul>`,
    `<script type="application/json" id="analytics-viewers-json">${JSON.stringify(payload.viewers)}</script>`,
  ];
}

export function openAnalyticsStream(c: Context) {
  const server = (c.env as { server?: BunServer } | undefined)?.server;
  server?.timeout?.(c.req.raw, 0);

  return streamSSE(c, async (stream) => {
    const detach = analyticsStreamHub.attach(stream);
    await analyticsStreamHub.sendInitial(stream);

    await new Promise<void>((resolve) => {
      stream.onAbort(() => {
        detach();
        resolve();
      });
    });
  });
}
