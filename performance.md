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

### Reading slow logs

- Correlate a browser response with machine logs via **`X-Request-Id`** (same value as `req_id=` on every `[slow:*]` line for that request).
- **`[slow:db]` on `method=get row_count=1` with product `WHERE slug = ?` in the multi-second range** is almost always SQLite **lock wait** (queueing behind cart/wishlist writes or WAL checkpoint), not a missing index — slug lookups use the primary key.
- **Healthy product HTML** is typically **~4–8** DB queries (`getProductDetails`, related products, layout cart/session, optional wishlist). **`queries` in the 40s** under load often reflects **AsyncLocalStorage mis-attribution** between concurrent Bun requests (see `requestTimingMiddleware`); treat very high counts skeptically unless reproduced on a quiet instance.
- **Mitigation:** catalog reads use a readonly `dbRead` connection; session/guest/cart-count reads should too so page renders do not serialize on the writer. Under stress, tail latency is dominated by **write contention** — see [loadtest/README.md](loadtest/README.md).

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

## Core Web Vitals bench (`bench:cwv`)

Default run compares **Datastar** (Fly), **Remix 3** (Workers), and **Next Faster** (Vercel). Origins sit in different regions — use **LCP−TTFB** for fair client-side comparison; raw TTFB/LCP need colocated deploys for apples-to-apples wall clock.

```bash
bun run bench:cwv
bun run bench:cwv -- --skip-next-faster    # 2-way vs Remix only
```

Set `IMAGE_CDN_BASE_URL` consistently across deployed twins when comparing image LCP. See [scripts.md](scripts.md).
