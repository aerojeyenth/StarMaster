# k6 load tests (StarMaster)

Realistic browse + search + occasional add-to-cart against a running deployment (default: prod sslip.io host).

## Prerequisites

Install [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) locally:

```bash
brew install k6
```

Or run via Docker (from repo root):

```bash
docker run --rm -i -v "$PWD/loadtest:/loadtest" -e BASE_URL -e ORIGIN -e PERF_TOKEN \
  -e K6_VUS_MAX -e K6_RAMP -e K6_HOLD -e K6_RAMP_DOWN \
  grafana/k6 run /loadtest/realistic-stress.js
```

## Environment variables

| Variable | Default | Purpose |
| -------- | ------- | ------- |
| `BASE_URL` | `https://starmaster.89.116.33.105.sslip.io` | Target host (no trailing slash) |
| `ORIGIN` | `BASE_URL` origin | CSRF `Origin` on POSTs (must match deployed `APP_ORIGIN`) |
| `PERF_TOKEN` | unset | Enables in-test polling of `/healthz/perf` (1 VU, every 15s) |
| `K6_VUS_MAX` | `80` | Peak virtual users |
| `K6_RAMP` | `3m` | Ramp-up duration |
| `K6_HOLD` | `10m` | Duration at peak VUs |
| `K6_RAMP_DOWN` | `2m` | Ramp-down duration (auto **10m / 15m / 5m** when `K6_VUS_MAX≥3000` if unset) |
| `K6_STRICT_THRESHOLDS` | `1` (implicit) | Set to `0` to skip pass/fail thresholds (useful when exploring breaking points) |

When `K6_VUS_MAX` is **≥3000** and ramp/hold/down are unset, defaults become **10m ramp → 15m at peak → 5m ramp-down**.

**Never commit `PERF_TOKEN`.** Use the value from Coolify secrets.

## Run

**Recommended first run** (low risk):

```bash
export BASE_URL=https://starmaster.89.116.33.105.sslip.io
export K6_VUS_MAX=20 K6_RAMP=1m K6_HOLD=2m K6_RAMP_DOWN=30s
k6 run loadtest/realistic-stress.js
```

**Full stress profile** (plan default, 80 concurrent users):

```bash
export BASE_URL=https://starmaster.89.116.33.105.sslip.io
export PERF_TOKEN='your-coolify-secret'
pnpm run loadtest:stress
```

**1000 concurrent users**:

```bash
export BASE_URL=https://starmaster.89.116.33.105.sslip.io
export PERF_TOKEN='your-coolify-secret'
pnpm run loadtest:1k
```

Auto stages when only `K6_VUS_MAX=1000`: **5m** ramp → **10m** at **1000** VUs → **3m** ramp-down. Thresholds: &lt; 5% errors, p(95) &lt; 10s.

**3000 concurrent users** (`K6_VUS_MAX=3000` during the hold phase):

```bash
export BASE_URL=https://starmaster.89.116.33.105.sslip.io
export PERF_TOKEN='your-coolify-secret'   # recommended
pnpm run loadtest:3k
```

Equivalent manual run:

```bash
export BASE_URL=https://starmaster.89.116.33.105.sslip.io
export K6_VUS_MAX=3000
# optional overrides: K6_RAMP=10m K6_HOLD=15m K6_RAMP_DOWN=5m
k6 run loadtest/realistic-stress.js
```

At peak load this is **3000 parallel VUs** (each with its own cookie jar), on the order of **~5–15 requests/s per VU** depending on latency → expect **tens of thousands of HTTP req/s** aggregate. That is far beyond what a single Bun + SQLite node is likely to serve comfortably; treat this as a breaking-point test, not an SLA test.

**Running 3000 VUs from your machine**

- k6 needs substantial **RAM and open file descriptors** (often **8 GB+ RAM** and ulimit raises for one process). If the runner exhausts memory, use [k6 distributed execution](https://grafana.com/docs/k6/latest/testing-guides/running-distributed-tests/) or Grafana Cloud k6.
- Increase ramp if the target or runner struggles: `K6_RAMP=15m K6_HOLD=20m`.
- Loosen or disable thresholds while exploring: `K6_STRICT_THRESHOLDS=0` (at `K6_VUS_MAX≥1000`, default thresholds are already relaxed to p95 &lt; 10s and &lt; 5% errors).

**Quick smoke** (2 VUs, short):

```bash
BASE_URL=https://starmaster.89.116.33.105.sslip.io \
  K6_VUS_MAX=2 K6_RAMP=10s K6_HOLD=30s K6_RAMP_DOWN=10s \
  k6 run loadtest/realistic-stress.js
```

## Parallel server-side monitoring

While k6 runs, in another terminal:

```bash
export BASE_URL=https://starmaster.89.116.33.105.sslip.io
export PERF_TOKEN='your-coolify-secret'
watch -n 15 "curl -fsS -H \"Authorization: Bearer $PERF_TOKEN\" \"$BASE_URL/healthz/perf\" | jq"
```

Or query snapshots without jq:

```bash
curl -fsS -H "Authorization: Bearer $PERF_TOKEN" "$BASE_URL/healthz/perf"
```

If `PERF_TOKEN` is set for k6, the script also logs rolling `http.page`, `http.api`, `http.static`, `http.image`, and `db.query` percentiles from the app process every 15s.

## Traffic mix

Per iteration (approximate):

| Share | Request |
| ----- | ------- |
| 35% | Collection or category HTML |
| 25% | Product (or category) HTML |
| 20% | `GET /api/search?q=...` |
| 10% | `styles.css` + `datastar.js` at URLs from homepage HTML (CDN when `STATIC_CDN_BASE_URL` is set on the app; first fetch per VU, then `If-None-Match` revalidation) |
| 10% | Product page then `POST /api/cart/add` (tab cookie + `Origin`) |

Setup discovers URLs from live `/` (and drills category/subcategory if needed).

## Thresholds

| `K6_VUS_MAX` | Default thresholds (when `K6_STRICT_THRESHOLDS` unset or not `0`) |
| ------------ | ----------------------------------------------------------------- |
| &lt; 1000 | &lt; 2% errors, p(95) &lt; 3000ms global; tagged `GET api search` / `POST cart add` p(95) &lt; 500ms |
| ≥ 1000 | &lt; 5% errors, p(95) &lt; 10000ms |
| any + `K6_STRICT_THRESHOLDS=0` | none (run always exits 0 unless k6 crashes) |

Tune in [`realistic-stress.js`](realistic-stress.js) / [`lib/env.js`](lib/env.js) after your first run.

## Production safety

1. **SQLite** — High concurrency increases lock contention and WAL size; watch container logs for `[slow:db]` / `[slow:page]` (see root [README](../README.md#performance-measurement)).
2. **Guest carts** — `POST /api/cart/add` creates guest rows; hourly cleanup prunes idle guests. Reduce cart share by editing weights in `realistic-stress.js` if DB growth is a concern.
3. **No auth load** — Login/signup are rate-limited (20 / 15 min / IP); scripts do not hit `/auth/*`.
4. **Coordinate** — Stress on shared prod can affect real users; prefer off-peak for the first high-VU run.
5. **CSRF** — If cart posts return **403**, confirm `ORIGIN` matches the Coolify `APP_ORIGIN` exactly (scheme + host).

## Static at the edge

Production HTML points static at the CDN; k6 discovers those URLs from `/` in setup (`discoverStaticAssets` in [`lib/discover.js`](lib/discover.js)) so stress does not hammer origin `/styles.css`. Origin may still serve static for local dev; `/healthz/perf` **`http.static`** should stay low on CDN-backed deploys while **`http.page`** / **`http.api`** reflect origin work. Repeated catalog HTML URLs reuse an in-process shell cache on origin (header still personalized per request).

## Files

- [`realistic-stress.js`](realistic-stress.js) — Main entry
- [`lib/env.js`](lib/env.js) — URL, stages, thresholds helpers
- [`lib/discover.js`](lib/discover.js) — HTML link discovery for realistic paths