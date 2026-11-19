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
| `K6_RAMP_DOWN` | `2m` | Ramp-down duration |

**Never commit `PERF_TOKEN`.** Use the value from Coolify secrets.

## Run

**Recommended first run** (low risk):

```bash
export BASE_URL=https://starmaster.89.116.33.105.sslip.io
export K6_VUS_MAX=20 K6_RAMP=1m K6_HOLD=2m K6_RAMP_DOWN=30s
k6 run loadtest/realistic-stress.js
```

**Full stress profile** (plan default):

```bash
export BASE_URL=https://starmaster.89.116.33.105.sslip.io
export PERF_TOKEN='your-coolify-secret'
pnpm run loadtest:stress
```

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

If `PERF_TOKEN` is set for k6, the script also logs rolling `http.page` and `db.query` percentiles from the app process every 15s.

## Traffic mix

Per iteration (approximate):

| Share | Request |
| ----- | ------- |
| 35% | Collection or category HTML |
| 25% | Product (or category) HTML |
| 20% | `GET /api/search?q=...` |
| 10% | `styles.css` + `datastar.js` |
| 10% | Product page then `POST /api/cart/add` (tab cookie + `Origin`) |

Setup discovers URLs from live `/` (and drills category/subcategory if needed).

## Thresholds

- `http_req_failed` &lt; 2%
- `http_req_duration` p(95) &lt; 3000ms

Tune in [`realistic-stress.js`](realistic-stress.js) / [`lib/env.js`](lib/env.js) after your first run.

## Production safety

1. **SQLite** — High concurrency increases lock contention and WAL size; watch container logs for `[slow:db]` / `[slow:page]` (see root [README](../README.md#performance-measurement)).
2. **Guest carts** — `POST /api/cart/add` creates guest rows; hourly cleanup prunes idle guests. Reduce cart share by editing weights in `realistic-stress.js` if DB growth is a concern.
3. **No auth load** — Login/signup are rate-limited (20 / 15 min / IP); scripts do not hit `/auth/*`.
4. **Coordinate** — Stress on shared prod can affect real users; prefer off-peak for the first high-VU run.
5. **CSRF** — If cart posts return **403**, confirm `ORIGIN` matches the Coolify `APP_ORIGIN` exactly (scheme + host).

## Files

- [`realistic-stress.js`](realistic-stress.js) — Main entry
- [`lib/env.js`](lib/env.js) — URL, stages, thresholds helpers
- [`lib/discover.js`](lib/discover.js) — HTML link discovery for realistic paths