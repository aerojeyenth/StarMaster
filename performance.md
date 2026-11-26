# Performance & load testing

Instrumentation is always on: rolling histograms (P50–P99.9), `Server-Timing` on HTML, and `[slow:*]` log lines above `PERF_SLOW_MS` (default **100ms**).

## Metrics

| Metric        | Meaning                      |
| ------------- | ---------------------------- |
| `db.query`    | SQLite statement             |
| `http.page`   | HTML handler (TTFB proxy)    |
| `http.api`    | `/api/*`, search, cart, …    |
| `http.static` | Bundled JS/CSS/SVG           |
| `http.image`  | `/img/:key` (cache + resize) |
| `sse.initial` | `/live` until first patch    |
| `sse.oneshot` | One-shot Datastar SSE        |

## `/healthz/perf`

```bash
curl -s http://localhost:3344/healthz/perf | jq
```

No auth when `PERF_TOKEN` is unset. If set, use `Authorization: Bearer …` (preferred) or `?token=`.

| Variable                   | Default  | Purpose                                            |
| -------------------------- | -------- | -------------------------------------------------- |
| `PERF_SLOW_MS`             | `100`    | Slow-log threshold                                 |
| `PERF_SAMPLE_MAX`          | `500000` | Samples per metric (per process)                   |
| `PERF_TOKEN`               | unset    | Required in production or endpoint returns **404** |
| `PERF_SUMMARY_INTERVAL_MS` | off      | Periodic `[perf:summary]`                          |

**Production:** set `PERF_TOKEN` in secrets; curl `/healthz` → `ok`; tail `[slow:` in logs. Histograms are per replica.

**UI:** [`/analytics`](http://localhost:3344/analytics) — views, users, active viewers, histograms, CPU/RAM (SSE `GET /analytics/stream`). [`/architecture`](http://localhost:3344/architecture) — stack notes.

Origin static: Docker build runs `precompress:static` (`public/precompressed/*`). Put a CDN or cache in front of immutable assets so stress runs stress HTML/API, not repeated full JS/CSS downloads.

## Load testing (k6)

Requires [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/).

```bash
bun run loadtest:stress          # default ramp (see loadtest/)
bun run loadtest:1k              # K6_VUS_MAX=1000
bun run loadtest:3k              # K6_VUS_MAX=3000
```

| Variable     | Typical use                              |
| ------------ | ---------------------------------------- |
| `BASE_URL`   | Target host (no trailing slash)          |
| `ORIGIN`     | CSRF; must match deployed `APP_ORIGIN`   |
| `PERF_TOKEN` | Polls `/healthz/perf` during test (1 VU) |

Full scenario, thresholds, and Docker k6: **[loadtest/README.md](loadtest/README.md)**.
