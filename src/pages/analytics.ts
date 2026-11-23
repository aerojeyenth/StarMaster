import { html, raw } from "hono/html";
import { renderSparklineCards } from "../lib/analytics-stream";
import type { DashboardPayload } from "../lib/analytics";
import { staticSrc } from "../lib/cdn";

export function AnalyticsPage(nonce: string, initial?: DashboardPayload) {
  const sparklines = initial ? renderSparklineCards(initial) : null;
  return html`
    <div
      id="analytics-dashboard"
      class="analytics-page"
      data-init="@get('/analytics/stream')"
      ${raw(`data-signals:analytics_page_views="'0'"`)}
      ${raw(`data-signals:analytics_registered_users="'0'"`)}
      ${raw(`data-signals:analytics_active_viewers="'0'"`)}
      ${raw(`data-signals:analytics_viewers_json="'[]'"`)}
      ${raw(`data-signals:analytics_stream_status="'connecting'"`)}
      ${raw(
        `data-on:datastar-fetch="const d=evt.detail; if (d.el?.id !== 'analytics-dashboard') return; if (d.type === 'retrying') $analytics_stream_status = 'reconnecting'; else if (d.type === 'retries-failed' || d.type === 'error') $analytics_stream_status = 'offline'; else if (d.type === 'started') $analytics_stream_status = 'connecting';"`,
      )}
      ${raw(
        `data-on:datastar-signal-patch="if (evt.detail && 'analytics_page_views' in evt.detail) $analytics_stream_status = 'live';"`,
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
          <p class="analytics-metric-hint">HTML pageviews in the last 45s</p>
          <p id="analytics-kpi-viewers" class="analytics-metric-value">—</p>
        </article>
        <article class="analytics-metric analytics-metric--lead">
          <span class="analytics-metric-kicker">Traffic</span>
          <h2 class="analytics-metric-title">Total views</h2>
          <p class="analytics-metric-hint">All-time HTML responses (excludes /analytics)</p>
          <p id="analytics-kpi-pageviews" class="analytics-metric-value">—</p>
        </article>
        <article class="analytics-metric analytics-metric--lead">
          <span class="analytics-metric-kicker">Accounts</span>
          <h2 class="analytics-metric-title">Registered users</h2>
          <p class="analytics-metric-hint">Accounts with password (non-guest)</p>
          <p id="analytics-kpi-registered" class="analytics-metric-value">—</p>
        </article>
        <article class="analytics-metric">
          <span class="analytics-metric-kicker">Compute</span>
          <h2 class="analytics-metric-title">Process CPU</h2>
          <p class="analytics-metric-hint">Since last tick</p>
          <p id="analytics-kpi-cpu" class="analytics-metric-value">—</p>
        </article>
        <article class="analytics-metric">
          <span class="analytics-metric-kicker">Memory</span>
          <h2 class="analytics-metric-title">Process RSS</h2>
          <p class="analytics-metric-hint">Resident set size</p>
          <p id="analytics-kpi-rss" class="analytics-metric-value">—</p>
        </article>
        <article class="analytics-metric">
          <span class="analytics-metric-kicker">Realtime</span>
          <h2 class="analytics-metric-title">SSE connections</h2>
          <p class="analytics-metric-hint">Cart live + dashboard</p>
          <p id="analytics-kpi-sse" class="analytics-metric-value">—</p>
        </article>
        <article class="analytics-metric analytics-metric--load">
          <span class="analytics-metric-kicker">Host</span>
          <h2 class="analytics-metric-title">Load average</h2>
          <div
            id="analytics-kpi-load"
            class="analytics-load-triple"
            role="group"
            aria-label="Load average over 1, 5, and 15 minutes"
          >
            <div class="analytics-load-item">
              <span class="analytics-load-window">1m</span>
              <span class="analytics-load-val">—</span>
            </div>
            <div class="analytics-load-item">
              <span class="analytics-load-window">5m</span>
              <span class="analytics-load-val">—</span>
            </div>
            <div class="analytics-load-item">
              <span class="analytics-load-window">15m</span>
              <span class="analytics-load-val">—</span>
            </div>
          </div>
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
                      id="analytics-sparkline-rss"
                      class="analytics-chart-card"
                      role="img"
                      aria-label="Process RSS"
                    >
                      <div class="analytics-chart-head">
                        <span class="analytics-chart-label">Process RSS</span>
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
              Mock city pins from tab IDs—not GeoIP. Drag the globe; scroll or use zoom controls.
            </p>
          </header>
          <div class="analytics-globe-split">
            <div class="analytics-playground-stage">
              <div class="analytics-globe-glow">
                <div class="analytics-globe-shell">
                  <canvas
                    id="analytics-globe"
                    width="512"
                    height="512"
                    aria-label="Interactive globe. Drag to rotate, scroll to zoom, or use the zoom controls."
                    role="img"
                  ></canvas>
                </div>
              </div>
              <div class="analytics-globe-controls" role="group" aria-label="Globe zoom">
                <button type="button" class="analytics-globe-btn" data-globe-zoom="out" aria-label="Zoom out">
                  −
                </button>
                <span id="analytics-globe-zoom-level" class="analytics-globe-zoom-level" aria-live="polite"
                  >100%</span
                >
                <button type="button" class="analytics-globe-btn" data-globe-zoom="in" aria-label="Zoom in">
                  +
                </button>
                <button type="button" class="analytics-globe-btn analytics-globe-btn--ghost" data-globe-zoom="reset">
                  Reset
                </button>
              </div>
            </div>
            <aside class="analytics-viewers-panel" aria-labelledby="analytics-viewers-heading">
              <h3 id="analytics-viewers-heading" class="analytics-viewers-panel-title">Viewers</h3>
              <p class="analytics-viewers-panel-desc">Sessions with HTML pageviews in the last 45s</p>
              <ul id="analytics-viewer-list" class="analytics-viewer-list analytics-viewer-list--playground">
                <li class="analytics-viewer-empty">Connecting…</li>
              </ul>
            </aside>
          </div>
          <script type="application/json" id="analytics-viewers-json">[]</script>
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
          <div id="analytics-perf-table-wrap" class="analytics-perf-wrap">
            <p class="analytics-viewer-empty">Waiting for stream…</p>
          </div>
        </section>
      </div>
    </div>
    <script type="module" nonce="${nonce}" src="${staticSrc("analytics-globe.js", "2")}"></script>
  `;
}
