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

### Product images (local → Git LFS)

Track `data/originals/*.jpg` and `data/img-cache/*.webp` in Git LFS (`.gitattributes`). The app reads those folders directly — no image zips.

```bash
git lfs install   # once per machine

bun run seed                # mirror JPGs → data/originals/
bun run warm:images         # WebP variants → data/img-cache/

git add data/originals data/img-cache
git commit -m "data: originals and warmed image cache"
git push
```

On another machine: `git clone … && git lfs pull`, then `bun run dev`. `seed` also runs `warm` when `WARM_IMAGE_CACHE` is not `false`; use `bun run warm:images` alone to rebuild WebP without re-importing SQL.

Docker images include `data/originals` and `data/img-cache` from the build context (run `git lfs pull` before `docker build`).

**Disable first-run bootstrap** (any combination):

| Variable             | Effect when `false`                                                     |
| -------------------- | ----------------------------------------------------------------------- |
| `AUTO_SEED`          | No background SQL import                                                |
| `SEED_MIRROR_IMAGES` | No download / no DB rewrite to local keys                               |
| `WARM_IMAGE_CACHE`   | No WebP pre-generation during seed (Docker default: `false` when cache is baked into the image) |

## Scripts

| Command                     | Description                                       |
| --------------------------- | ------------------------------------------------- |
| `bun run dev`               | Watch mode                                        |
| `bun run start`             | Production server                                 |
| `bun run seed`              | Import catalog + mirror + optional cache warm     |
| `bun run warm:images`       | Pre-build WebP cache from `data/originals` (commit via Git LFS) |
| `bun run typecheck`         | `tsc --noEmit`                                    |

## Performance measurement

Instrumentation is always on: rolling histograms (min / max / P50 / P90 / P99 / P99.9 as `p999`), `Server-Timing` on HTML responses, and stdout lines only when something exceeds `PERF_SLOW_MS` (default **100ms**).

| Metric        | Meaning                                               |
| ------------- | ----------------------------------------------------- |
| `db.query`    | Single SQLite statement                               |
| `http.page`   | HTML document handler time (server TTFB proxy)        |
| `http.api`    | Non-HTML API handlers (`/api/*`, search, cart, …)     |
| `http.static` | Bundled JS/CSS/SVG (`/datastar.js`, `/styles.css`, …) |
| `http.image`  | On-demand WebP at `/img/:key` (disk cache + resize)   |
| `sse.initial` | `GET /api/sse/cart` until the first SSE patch         |
| `sse.oneshot` | Datastar one-shot SSE (e.g. auth form errors)         |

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

## Docker / Coolify

Compose uses `expose: 3000` (no host port bind) so Coolify’s proxy can route traffic without fighting over `0.0.0.0:3000`.

```bash
# Local: publish the port yourself
docker compose run --rm --service-ports -p 3000:3000 starmaster
# or
docker build -t starmaster . && docker run --rm -p 3000:3000 -v starmaster_data:/data starmaster
```

In Coolify (Docker Compose resource):

- Port / expose **3000**, persistent volume on `/data` (SQLite + catalog `data.zip` cache — product images live under `/app/data` baked into the image)
- Set `APP_ORIGIN` to the public origin (`https://your-host`). A trailing slash is fine
- Defaults: `AUTO_SEED=true`, `SEED_MIRROR_IMAGES=true`, `WARM_IMAGE_CACHE=false` (pre-built `data/img-cache` in the image). Set `SEED_MIRROR_IMAGES=false` to keep hotlinked blob URLs
- Full catalog seeds in the background on an empty volume. A restart resumes empty tables and does not wipe rows already imported. `meta.seeded_at` is written after the SQL import and indexes, not after image mirror/warm
- Optional: set `SEED_PRODUCT_LIMIT` in Coolify to cap product count
- Watch progress: `tail -f /data/seed.log` inside the container
- To throw away the volume's catalog and import again: `FORCE_RESEED=1` on a one-off `bun scripts/seed.ts`
