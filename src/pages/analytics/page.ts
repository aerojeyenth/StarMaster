import { html, raw } from "hono/html";
import type { DashboardPayload } from "@/lib/analytics";
import {
  analyticsDashboardSignalAttrs,
  kpiMetricHtml,
  renderPerfTableHtml,
  renderSparklineCards,
  renderViewerListHtml,
  renderViewersJson,
} from "@/lib/analytics-stream";
import { staticSrc } from "@/lib/cdn";

export function AnalyticsPage(nonce: string, initial?: DashboardPayload) {
  const sparklines = initial ? renderSparklineCards(initial) : null;
  const kpis = initial ? kpiMetricHtml(initial) : null;
  const signalAttrs = initial
    ? analyticsDashboardSignalAttrs(initial)
    : `data-signals:analytics_page_views="'0'"
      data-signals:analytics_registered_users="'0'"
      data-signals:analytics_active_viewers="'0'"
      data-signals:_analytics_viewers_json="'[]'"
      data-signals:analytics_stream_status="'connecting'"`;
  return html`
    <div
      id="analytics-dashboard"
      class="analytics-page"
      data-init="@get('/analytics/stream')"
      ${raw(signalAttrs)}
      ${raw(
        `data-on:datastar-fetch="const d=evt.detail; if (d.el?.id !== 'analytics-dashboard') return; if (d.type === 'retrying') $analytics_stream_status = 'reconnecting'; else if (d.type === 'retries-failed' || d.type === 'error') $analytics_stream_status = 'offline'; else if (d.type === 'started') $analytics_stream_status = 'connecting';"`,
      )}
      ${raw(`data-on:offline__window="$analytics_stream_status = 'offline'"`)}
    >
      <header class="analytics-hero">
        <div class="analytics-hero-copy">
          <p class="analytics-eyebrow">Operations</p>
          <div class="analytics-hero-title-row">
            <h1 id="main-heading" tabindex="-1">Live analytics</h1>
            <div
              id="analytics-stream-status"
              class="analytics-status analytics-status--connecting"
              role="status"
              aria-live="polite"
              ${raw(`data-class:analytics-status--live="$analytics_stream_status === 'live'"`)}
              ${raw(`data-class:analytics-status--reconnecting="$analytics_stream_status === 'reconnecting'"`)}
              ${raw(`data-class:analytics-status--offline="$analytics_stream_status === 'offline'"`)}
              ${raw(`data-class:analytics-status--connecting="$analytics_stream_status === 'connecting'"`)}
            >
              <span class="analytics-status-dot" aria-hidden="true"></span>
              <span
                class="analytics-status-label"
                ${raw(
                  `data-text="$analytics_stream_status === 'live' ? 'Streaming' : $analytics_stream_status === 'reconnecting' ? 'Reconnecting…' : $analytics_stream_status === 'offline' ? 'Offline' : 'Connecting…'"`,
                )}
                >Connecting…</span
              >
            </div>
          </div>
          <p class="analytics-hero-lede">
            Single-process health, traffic, and latency from an in-memory feed. Every dashboard tab
            shares one <code>/analytics/stream</code> channel—patches arrive every few seconds.
          </p>
        </div>
      </header>

      <section class="analytics-metrics analytics-metrics--strip" aria-label="Key metrics">
        <article class="analytics-metric analytics-metric--lead">
          <span class="analytics-metric-kicker">Audience</span>
          <h2 class="analytics-metric-title">Active viewers</h2>
          <p class="analytics-metric-hint">
            Distinct <code>tab_id</code> cookies active in the last 45s (page loads + live SSE)
          </p>
          <p id="analytics-kpi-viewers" class="analytics-metric-value">
            ${kpis ? raw(kpis.viewers) : "—"}
          </p>
        </article>
        <article class="analytics-metric analytics-metric--lead">
          <span class="analytics-metric-kicker">Traffic</span>
          <h2 class="analytics-metric-title">Total views</h2>
          <p class="analytics-metric-hint">
            All-time page loads (excludes /analytics and unused prefetches)
          </p>
          <p id="analytics-kpi-pageviews" class="analytics-metric-value">
            ${kpis ? raw(kpis.pageviews) : "—"}
          </p>
        </article>
        <article class="analytics-metric analytics-metric--lead">
          <span class="analytics-metric-kicker">Accounts</span>
          <h2 class="analytics-metric-title">Registered users</h2>
          <p class="analytics-metric-hint">Accounts with password (non-guest)</p>
          <p id="analytics-kpi-registered" class="analytics-metric-value">
            ${kpis ? raw(kpis.registered) : "—"}
          </p>
        </article>
        <article class="analytics-metric">
          <span class="analytics-metric-kicker">Compute</span>
          <h2 class="analytics-metric-title">CPU load</h2>
          <p class="analytics-metric-hint">1-minute system load, normalized per core</p>
          <p id="analytics-kpi-cpu" class="analytics-metric-value">
            ${kpis ? raw(kpis.cpu) : "—"}
          </p>
        </article>
        <article class="analytics-metric">
          <span class="analytics-metric-kicker">Memory</span>
          <h2 class="analytics-metric-title">Host RAM</h2>
          <p class="analytics-metric-hint">Used / total system memory</p>
          <p id="analytics-kpi-memory" class="analytics-metric-value">
            ${kpis ? raw(kpis.memory) : "—"}
          </p>
        </article>
        <article class="analytics-metric">
          <span class="analytics-metric-kicker">Realtime</span>
          <h2 class="analytics-metric-title">SSE connections</h2>
          <p class="analytics-metric-hint">Cart live + dashboard</p>
          <p id="analytics-kpi-sse" class="analytics-metric-value">${kpis ? raw(kpis.sse) : "—"}</p>
        </article>
      </section>

      <div class="analytics-bento">
        <section
          class="analytics-panel analytics-panel--charts"
          aria-labelledby="analytics-charts-heading"
        >
          <div class="analytics-panel-head">
            <div>
              <h2 id="analytics-charts-heading">Trends</h2>
              <p class="analytics-panel-desc">
                Rolling sparklines from the same buffers as health checks.
              </p>
            </div>
          </div>
          <div class="analytics-chart-grid" aria-label="Live charts">
            ${
              sparklines
                ? raw(sparklines.join(""))
                : html`
                    <div
                      id="analytics-sparkline-page"
                      class="analytics-chart-card"
                      role="img"
                      aria-label="HTTP page p50"
                    >
                      <div class="analytics-chart-head">
                        <span class="analytics-chart-label">HTTP page p50</span>
                        <span class="analytics-chart-value">—</span>
                      </div>
                      <div class="analytics-chart-canvas" aria-hidden="true"></div>
                    </div>
                    <div
                      id="analytics-sparkline-memory"
                      class="analytics-chart-card"
                      role="img"
                      aria-label="Host RAM used"
                    >
                      <div class="analytics-chart-head">
                        <span class="analytics-chart-label">Host RAM used</span>
                        <span class="analytics-chart-value">—</span>
                      </div>
                      <div class="analytics-chart-canvas" aria-hidden="true"></div>
                    </div>
                    <div
                      id="analytics-sparkline-sse"
                      class="analytics-chart-card"
                      role="img"
                      aria-label="SSE connections"
                    >
                      <div class="analytics-chart-head">
                        <span class="analytics-chart-label">SSE connections</span>
                        <span class="analytics-chart-value">—</span>
                      </div>
                      <div class="analytics-chart-canvas" aria-hidden="true"></div>
                    </div>
                  `
            }
          </div>
        </section>

        <section class="analytics-playground" aria-labelledby="analytics-globe-heading">
          <header class="analytics-playground-intro">
            <p class="analytics-playground-eyebrow">Presence</p>
            <h2 id="analytics-globe-heading">Live map</h2>
            <p class="analytics-playground-lede">
              Baseline hubs and arcs into Dublin are server-driven mocks, not real locations. Live
              × counts reflect active tabs in the last 45s; each tab’s city is assigned
              deterministically from its id on the server.
            </p>
          </header>
          <div class="analytics-globe-split">
            <div class="analytics-playground-stage">
              <button
                type="button"
                class="analytics-globe-btn analytics-globe-reset"
                data-globe-zoom="reset"
                aria-label="Reset globe view"
              >
                Reset
              </button>
              <div class="analytics-globe-glow">
                <div class="analytics-globe-shell">
                  <canvas
                    id="analytics-globe"
                    width="512"
                    height="512"
                    aria-label="Interactive globe. Drag to rotate or scroll to zoom."
                    role="img"
                  ></canvas>
                </div>
              </div>
            </div>
            <aside class="analytics-viewers-panel" aria-labelledby="analytics-viewers-heading">
              <h3 id="analytics-viewers-heading" class="analytics-viewers-panel-title">Viewers</h3>
              <p class="analytics-viewers-panel-desc">
                Active HTML sessions in the last 45s; city names are server mocks keyed by tab id, not
                geolocation.
              </p>
              ${
                initial
                  ? raw(renderViewerListHtml(initial))
                  : html`<ul
                    id="analytics-viewer-list"
                    class="analytics-viewer-list analytics-viewer-list--playground"
                  >
                    <li class="analytics-viewer-empty">Connecting…</li>
                  </ul>`
              }
            </aside>
          </div>
          <script type="application/json" id="analytics-viewers-json">
            ${initial ? raw(renderViewersJson(initial)) : "[]"}
          </script>
        </section>

        <section
          class="analytics-panel analytics-panel--latency"
          aria-labelledby="analytics-perf-heading"
        >
          <div class="analytics-panel-head">
            <div>
              <h2 id="analytics-perf-heading">Latency percentiles</h2>
              <p class="analytics-panel-desc">
                In-process histograms; mirrors <code>/healthz/perf</code>.
              </p>
            </div>
          </div>
          ${
            initial
              ? raw(renderPerfTableHtml(initial))
              : html`<div id="analytics-perf-table-wrap" class="analytics-perf-wrap">
                  <p class="analytics-viewer-empty">Waiting for stream…</p>
                </div>`
          }
        </section>
      </div>
    </div>
    <script type="module" nonce="${nonce}" src="${staticSrc("analytics-globe.js", "10")}"></script>
  `;
}
