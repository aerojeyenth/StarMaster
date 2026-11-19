# StarMaster

A naive multi-page NextFaster clone built with:

- **Hono** + `hono/html`
- **Bun** (`bun:sqlite`, `Bun.Image`, `Bun.password`)
- **Datastar** (SSE element patches, minimal signals)
- Custom session auth, server-side guest carts (`$tabId` via `data-signals:tab-id__ifmissing`), live multi-session cart sync

## Quick start

```bash
bun install
bun run seed                           # full catalog (~1M products)
PORT=3456 bun run dev                  # default is 3344
```

Open http://localhost:3344 (or whatever `PORT` you set).

Small local seed (samples across subcategories, then drops empty ones):

```bash
SEED_PRODUCT_LIMIT=5000 bun run seed
```

`SEED_PRODUCT_LIMIT` used to take the first N product rows, which left most subcategory pages empty. Limited seeds now spread products across subcategories and prune taxonomy nodes with zero products.

Re-import after changing the limit:

```bash
FORCE_RESEED=1 bun run seed
# or
FORCE_RESEED=1 SEED_PRODUCT_LIMIT=5000 bun run seed
```

Uses `../NextFaster/data/data.sql` when present; otherwise downloads NextFaster's `data.zip`.

## Scripts

| Command             | Description                    |
| ------------------- | ------------------------------ |
| `bun run dev`       | Watch mode                     |
| `bun run start`     | Production server              |
| `bun run seed`      | Import catalog + mirror images |
| `bun run typecheck` | `tsc --noEmit`                 |

## Performance measurement

Instrumentation is always on: rolling histograms (P50 / P90 / P99), `Server-Timing` on HTML responses, and stdout lines only when something exceeds `PERF_SLOW_MS` (default **100ms**).

| Metric        | Meaning                                        |
| ------------- | ---------------------------------------------- |
| `db.query`    | Single SQLite statement                        |
| `http.page`   | HTML document handler time (server TTFB proxy) |
| `http.api`    | Non-HTML API handlers                          |
| `sse.initial` | `GET /api/sse/cart` until the first SSE patch  |
| `sse.oneshot` | Datastar one-shot SSE (e.g. auth form errors)  |

**Local snapshot:** `curl -s http://localhost:3344/healthz/perf | jq`

With `PERF_TOKEN` set, send **either** (not both required) a Bearer header or `?token=`:  
`/healthz/perf?token=YOUR_TOKEN` or `Authorization: Bearer YOUR_TOKEN`. Query tokens are convenient but can end up in logs and history; prefer the header for scripted access.

**Slow tail in logs:** `[slow:db]`, `[slow:page]`, `[slow:api]`, `[slow:sse:initial]`, `[slow:sse:oneshot]`

| Variable                   | Default | Purpose                                             |
| -------------------------- | ------- | --------------------------------------------------- |
| `PERF_SLOW_MS`             | `100`   | Log threshold (histograms still record all samples) |
| `PERF_SAMPLE_MAX`          | `2000`  | Rolling window per metric                           |
| `PERF_TOKEN`               | unset   | Secret for `/healthz/perf` (`?token=` or Bearer)    |
| `PERF_SUMMARY_INTERVAL_MS` | off     | Optional periodic `[perf:summary]` log line         |

### Production (Coolify / Docker)

1. Set `PERF_TOKEN` in Coolify secrets (long random string). Without it, `/healthz/perf` returns **404** when `NODE_ENV=production`.
2. Optional: `PERF_SLOW_MS`, `PERF_SAMPLE_MAX` in the service environment.
3. Confirm `curl https://your-host/healthz` → `ok`; `/healthz/perf` without a token → `404` in production if `PERF_TOKEN` is unset.
4. After traffic:  
   `https://your-host/healthz/perf?token=YOUR_TOKEN` or  
   `curl -fsS -H "Authorization: Bearer $PERF_TOKEN" https://your-host/healthz/perf | jq`
5. Tail container logs for `[slow:` lines when debugging outliers.
6. HTML responses include `Server-Timing: total;dur=…, db;dur=…` (visible in browser DevTools).

Histograms are **per process**; multiple replicas each hold their own sample window.

## Docker / Coolify

Compose uses `expose: 3000` (no host port bind) so Coolify’s proxy can route traffic without fighting over `0.0.0.0:3000`.

```bash
# Local: publish the port yourself
docker compose run --rm --service-ports -p 3000:3000 starmaster
# or
docker build -t starmaster . && docker run --rm -p 3000:3000 -v starmaster_data:/data starmaster
```

In Coolify (Docker Compose resource):

- Port / expose **3000**, persistent volume on `/data`
- Set `APP_ORIGIN` to the public origin (`https://your-host`). A trailing slash is fine
- `SEED_MIRROR_IMAGES=false` (compose default). Catalog images are the dump's public blob URLs, so the site does not download ~1M files onto the volume
- Full catalog seeds in the background. A restart resumes empty tables and does not wipe rows already imported. `meta.seeded_at` is written after the SQL import and indexes, not after image downloads
- Optional: set `SEED_PRODUCT_LIMIT` in Coolify to cap product count
- Watch progress: `tail -f /data/seed.log` inside the container
- To throw away the volume's catalog and import again: `FORCE_RESEED=1` on a one-off `bun scripts/seed.ts`
