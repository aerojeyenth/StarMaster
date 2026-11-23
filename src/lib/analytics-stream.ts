import type { Context } from "hono";
import { type SSEStreamingApi, streamSSE } from "hono/streaming";
import { buildDashboardPayload } from "./analytics";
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

  private liveStats() {
    const cart = liveBus.stats();
    return {
      sseConnections: cart.sseConnections,
      distinctPrincipals: cart.distinctPrincipals,
      analyticsStreamClients: this.clients.size,
    };
  }

  private async broadcastTick() {
    if (this.clients.size === 0) return;

    const payload = buildDashboardPayload(this.liveStats());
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
    const payload = buildDashboardPayload(this.liveStats());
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

function dashboardSignals(
  payload: ReturnType<typeof buildDashboardPayload>,
): Record<string, unknown> {
  return {
    analytics_page_views: payload.pageViews,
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

function sparklineSvg(id: string, title: string, values: number[], unit: string): string {
  const pts = sparklinePath(values, SPARK_W, SPARK_H);
  const last = values.length ? values[values.length - 1]! : 0;
  return `<div id="${id}" class="analytics-sparkline" role="img" aria-label="${escapeHtml(title)}">
  <div class="analytics-sparkline-header">
    <span class="analytics-sparkline-label">${escapeHtml(title)}</span>
    <span class="analytics-sparkline-value">${last}${escapeHtml(unit)}</span>
  </div>
  <svg class="analytics-sparkline-svg" viewBox="0 0 ${SPARK_W} ${SPARK_H}" preserveAspectRatio="none" aria-hidden="true">
    <polyline class="analytics-sparkline-line" fill="none" points="${pts}" />
  </svg>
</div>`;
}

function kpiPatches(payload: ReturnType<typeof buildDashboardPayload>): string[] {
  const mem = payload.memory;
  return [
    `<p id="analytics-kpi-viewers" class="analytics-kpi-value">${payload.activeViewerCount}</p>`,
    `<p id="analytics-kpi-pageviews" class="analytics-kpi-value">${payload.pageViews.toLocaleString()}</p>`,
    `<p id="analytics-kpi-cpu" class="analytics-kpi-value">${payload.processCpuPercent}<span class="analytics-unit">%</span></p>`,
    `<p id="analytics-kpi-rss" class="analytics-kpi-value">${mem.rssMb}<span class="analytics-unit"> MB</span></p>`,
    `<p id="analytics-kpi-sse" class="analytics-kpi-value">${payload.live.sseConnections + payload.live.analyticsStreamClients}</p>`,
    `<p id="analytics-kpi-load" class="analytics-kpi-value muted">${payload.loadAvg.map((n) => n.toFixed(2)).join(" · ")}</p>`,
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
      ? `<li class="muted">No recent HTML pageviews in the last 45s</li>`
      : payload.viewers
          .map(
            (v) =>
              `<li><span class="analytics-viewer-label">${escapeHtml(v.label)}</span>
              <span class="muted"> · ${escapeHtml(v.tabId.slice(0, 8))}…</span></li>`,
          )
          .join("");
  return [
    `<ul id="analytics-viewer-list" class="analytics-viewer-list">${items}</ul>`,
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
