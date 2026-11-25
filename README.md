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

`bun run seed` is idempotent when nothing changed: it skips SQL import, FTS rebuild, mirror, and WebP warm when markers and on-disk state already match. Use `FORCE_SEED_INDEX=1` to rebuild search indexes only, or `FORCE_IMAGE_WARM=1` to regenerate every WebP variant.

Uses `../NextFaster/data/data.sql` when present; otherwise downloads NextFaster's `data.zip`.

### Product images (not in git)

`data/originals/` and `data/img-cache/` are **gitignored**. Generate them on each machine or persist them on the server volume — commits are **code only**, so deploys do not download tens of thousands of image files.

```bash
bun run seed                # mirror JPGs → data/originals/ (SEED_MIRROR_IMAGES=true)
bun run warm:images         # optional: WebP variants → data/img-cache/
```

`seed` also warms when `WARM_IMAGE_CACHE` is not `false` (default locally). Use `bun run warm:images` to rebuild WebP without re-importing SQL. By default, `bun run dev` / `bun run start` block until missing WebP variants are built (`WARM_IMAGE_CACHE_ON_BOOT=true`; skipped when the cache is already complete). Set `WARM_IMAGE_CACHE_ON_BOOT=false` to listen immediately and generate `/img/*` on demand.

**Removing images already tracked in git:** after pulling this change, run  
`git rm -r --cached data/originals data/img-cache` once, then commit. History may still contain old blobs; use `git filter-repo` only if you need to shrink the remote.

**Disable first-run bootstrap** (any combination):

| Variable                   | Effect when `false`                                                                             |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| `AUTO_SEED`                | No background SQL import                                                                        |
| `SEED_MIRROR_IMAGES`       | No download / no DB rewrite to local keys                                                       |
| `WARM_IMAGE_CACHE`         | No WebP pre-generation during seed (Docker default: `false` when cache is baked into the image) |
| `WARM_IMAGE_CACHE_ON_BOOT` | No blocking WebP warm at process start (Docker default: `false`)                                |

## Scripts

| Command                      | Description                                                                                        |
| ---------------------------- | -------------------------------------------------------------------------------------------------- |
| `bun run dev`                | Watch mode                                                                                         |
| `bun run start`              | Production server                                                                                  |
| `bun run seed`               | Import catalog + mirror + optional cache warm                                                      |
| `bun run warm:images`        | Pre-build WebP cache from `data/originals` (gitignored)                                            |
| `bun run cf:r2:init`         | Create R2 bucket via Wrangler (one-time; token or `wrangler login`)                                |
| `bun run sync:cdn`           | Upload static + WebP cache to Cloudflare R2 (see [docs/cloudflare-cdn.md](docs/cloudflare-cdn.md)) |
| `bun run precompress:static` | Build-time `.br`/`.gz` sidecars for origin static                                                  |
| `bun run typecheck`          | `tsc --noEmit`                                                                                     |

## Performance measurement

Instrumentation is always on: rolling histograms (min / max / P50 / P90 / P99 / P99.9 as `p999`), `Server-Timing` on HTML responses, and stdout lines only when something exceeds `PERF_SLOW_MS` (default **100ms**).

| Metric        | Meaning                                               |
| ------------- | ----------------------------------------------------- |
| `db.query`    | Single SQLite statement                               |
| `http.page`   | HTML document handler time (server TTFB proxy)        |
| `http.api`    | Non-HTML API handlers (`/api/*`, search, cart, …)     |
| `http.static` | Bundled JS/CSS/SVG (`/datastar.js`, `/styles.css`, …) |
| `http.image`  | On-demand WebP at `/img/:key` (disk cache + resize)   |
| `sse.initial` | `GET /live?topics=…` until the first SSE patch        |
| `sse.oneshot` | Datastar one-shot SSE (auth errors, add-to-cart msg)  |

**Local snapshot:** `curl -s http://localhost:3344/healthz/perf | jq`

With `PERF_TOKEN` set, send **either** (not both required) a Bearer header or `?token=`:  
`/healthz/perf?token=YOUR_TOKEN` or `Authorization: Bearer YOUR_TOKEN`. Query tokens are convenient but can end up in logs and history; prefer the header for scripted access.

**Slow tail in logs:** `[slow:db]`, `[slow:page]`, `[slow:api]`, `[slow:static]`, `[slow:image]`, `[slow:sse:initial]`, `[slow:sse:oneshot]`

**Static at the edge:** Production images run `bun run precompress:static` at build time (`public/precompressed/*.br` / `*.gz`). Origin serves pre-encoded bytes and skips runtime Brotli on static paths. For real traffic, put a CDN or Traefik response cache in front of `*.js`, `/styles.css`, and other immutable assets so stress runs measure HTML/API on origin, not repeated full static downloads.

| Variable                   | Default  | Purpose                                             |
| -------------------------- | -------- | --------------------------------------------------- |
| `PERF_SLOW_MS`             | `100`    | Log threshold (histograms still record all samples) |
| `PERF_SAMPLE_MAX`          | `500000` | Rolling window per metric (≈ tens of MB RAM)        |
| `PERF_TOKEN`               | unset    | Secret for `/healthz/perf` (`?token=` or Bearer)    |
| `PERF_SUMMARY_INTERVAL_MS` | off      | Optional periodic `[perf:summary]` log line         |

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

**Live dashboard:** [`/analytics`](http://localhost:3344/analytics) is a public ops view: all-time HTML page views (`meta.page_views_total`), registered user count, in-memory “active viewers” (HTML hits in the last ~45s), the same latency histograms as `/healthz/perf`, process CPU, host RAM usage, and sparklines pushed over a **shared** SSE channel (`GET /analytics/stream`) via Datastar signals and element patches. Globe markers use mocked geography derived from tab IDs—not GeoIP. Active viewers are single-process; lifetime views and user counts come from SQLite. No extra Docker packages are required.

### Cloudflare CDN (R2)

Static JS/CSS/SVG and pre-warmed WebP images can be served from a **proxied custom domain** on Cloudflare (global edge). The app on Coolify keeps HTML, API, auth, and SSE.

1. One-time dashboard setup: [docs/cloudflare-cdn.md](docs/cloudflare-cdn.md)
2. `bun run warm:images` then `bun run sync:cdn` (R2 API credentials on the job only)
3. CDN URLs default in [Dockerfile](Dockerfile) / [docker-compose.yml](docker-compose.yml) to `https://cdn.starmaster.online/static` and `.../img` (override in Coolify if needed).

Leave both CDN env vars empty in `.env` for local `bun run dev` (same-origin `/styles.css`, `/img/...`). For local Docker without CDN, set `STATIC_CDN_BASE_URL=` and `IMAGE_CDN_BASE_URL=` in compose env.

## Docker / Coolify

Compose uses `expose: 3000` (no host port bind) so Coolify’s proxy can route traffic without fighting over `0.0.0.0:3000`.

```bash
# Local: publish the port yourself (compose mounts DB + image dirs on named volumes)
docker compose run --rm --service-ports -p 3000:3000 starmaster
```

Compose persists **`/data`** (SQLite), **`/app/data/originals`**, and **`/app/data/img-cache`** on named volumes so redeploys do not re-download images.

In Coolify (Docker Compose resource):

- Port / expose **3000**; map the three compose volumes (`starmaster_data`, `starmaster_originals`, `starmaster_img_cache`) to persistent storage
- Set `APP_ORIGIN` to the public origin (`https://your-host`). A trailing slash is fine
- Defaults: `AUTO_SEED=true`, `SEED_MIRROR_IMAGES=true`, `WARM_IMAGE_CACHE=false` (WebP on demand or run `bun run warm:images` once inside the container). Set `SEED_MIRROR_IMAGES=false` to keep hotlinked blob URLs
- Full catalog seeds in the background on an empty volume. A restart resumes empty tables and does not wipe rows already imported. `meta.seeded_at` is written after the SQL import and indexes, not after image mirror/warm
- Optional: set `SEED_PRODUCT_LIMIT` in Coolify to cap product count
- Watch progress: `tail -f /data/seed.log` inside the container
- To throw away the volume's catalog and import again: `FORCE_RESEED=1` on a one-off `bun scripts/seed.ts`
