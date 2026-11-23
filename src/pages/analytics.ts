import { html, raw } from "hono/html";
import { staticSrc } from "../lib/cdn";

export function AnalyticsPage(nonce: string) {
  return html`
    <div
      id="analytics-dashboard"
      class="analytics-page order-page architecture-page"
      data-init="@get('/analytics/stream')"
      ${raw(`data-signals:analytics_page_views="'0'"`)}
      ${raw(`data-signals:analytics_active_viewers="'0'"`)}
      ${raw(`data-signals:analytics_viewers_json="'[]'"`)}
    >
      <div class="page-heading">
        <h1 id="main-heading" tabindex="-1">Analytics</h1>
        <p class="page-lede muted">
          Live ops snapshot for this server process. All viewers share one SSE channel—metrics,
          sparklines, and the globe update together every few seconds via Datastar signals and
          element patches.
        </p>
      </div>

      <section class="analytics-grid" aria-label="Key metrics">
        <article class="architecture-card analytics-kpi">
          <h2 class="analytics-kpi-title">Active viewers</h2>
          <p class="muted analytics-kpi-hint">HTML pageviews in the last 45s</p>
          <p id="analytics-kpi-viewers" class="analytics-kpi-value">—</p>
        </article>
        <article class="architecture-card analytics-kpi">
          <h2 class="analytics-kpi-title">Page views</h2>
          <p class="muted analytics-kpi-hint">Total HTML responses</p>
          <p id="analytics-kpi-pageviews" class="analytics-kpi-value">—</p>
        </article>
        <article class="architecture-card analytics-kpi">
          <h2 class="analytics-kpi-title">Process CPU</h2>
          <p class="muted analytics-kpi-hint">Since last tick</p>
          <p id="analytics-kpi-cpu" class="analytics-kpi-value">—</p>
        </article>
        <article class="architecture-card analytics-kpi">
          <h2 class="analytics-kpi-title">Process RSS</h2>
          <p class="muted analytics-kpi-hint">Resident set size</p>
          <p id="analytics-kpi-rss" class="analytics-kpi-value">—</p>
        </article>
        <article class="architecture-card analytics-kpi">
          <h2 class="analytics-kpi-title">SSE connections</h2>
          <p class="muted analytics-kpi-hint">Cart live + this dashboard</p>
          <p id="analytics-kpi-sse" class="analytics-kpi-value">—</p>
        </article>
        <article class="architecture-card analytics-kpi">
          <h2 class="analytics-kpi-title">Load average</h2>
          <p class="muted analytics-kpi-hint">1m · 5m · 15m</p>
          <p id="analytics-kpi-load" class="analytics-kpi-value muted">—</p>
        </article>
      </section>

      <section class="architecture-card analytics-globe-section" aria-labelledby="analytics-globe-heading">
        <h2 id="analytics-globe-heading">Viewers (mock geography)</h2>
        <p class="muted">
          Locations are deterministic mocks from tab IDs—not GeoIP. Markers refresh from the shared
          SSE feed.
        </p>
        <div class="analytics-globe-wrap">
          <canvas
            id="analytics-globe"
            style="width: min(100%, 22rem); aspect-ratio: 1"
            aria-label="Rotating globe. Drag or use arrow keys to rotate."
            role="img"
          ></canvas>
        </div>
        <p class="muted analytics-globe-hint">
          Drag to rotate · Uses site light/dark mode (footer toggle)
        </p>
        <ul id="analytics-viewer-list" class="analytics-viewer-list">
          <li class="muted">Connecting…</li>
        </ul>
        <script type="application/json" id="analytics-viewers-json">[]</script>
      </section>

      <section class="analytics-sparklines" aria-label="Live charts">
        <div id="analytics-sparkline-page" class="analytics-sparkline architecture-card">
          <div class="analytics-sparkline-header">
            <span class="analytics-sparkline-label">HTTP page p50</span>
            <span class="analytics-sparkline-value">—</span>
          </div>
        </div>
        <div id="analytics-sparkline-rss" class="analytics-sparkline architecture-card">
          <div class="analytics-sparkline-header">
            <span class="analytics-sparkline-label">Process RSS</span>
            <span class="analytics-sparkline-value">—</span>
          </div>
        </div>
        <div id="analytics-sparkline-sse" class="analytics-sparkline architecture-card">
          <div class="analytics-sparkline-header">
            <span class="analytics-sparkline-label">SSE connections</span>
            <span class="analytics-sparkline-value">—</span>
          </div>
        </div>
      </section>

      <section class="architecture-card" aria-labelledby="analytics-perf-heading">
        <h2 id="analytics-perf-heading">Latency percentiles</h2>
        <p class="muted">Same in-process histograms as <code>/healthz/perf</code>.</p>
        <div id="analytics-perf-table-wrap" class="analytics-perf-wrap">
          <p class="muted">Waiting for stream…</p>
        </div>
      </section>
    </div>
    <script type="module" nonce="${nonce}" src="${staticSrc("analytics-globe.js", "5")}"></script>
  `;
}
