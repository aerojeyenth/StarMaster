# Optional scripts & deploy

Bun tasks from `package.json` (not the `scripts/` source folder). Day-to-day: `dev`, `start`, `seed` — see [README](README.md).

## Commands

| Command                        | Description                                           |
| ------------------------------ | ----------------------------------------------------- |
| `warm:images`                  | WebP cache from `data/originals/` → `data/img-cache/` |
| `precompress:static`           | `.br`/`.gz` under `public/precompressed/`             |
| `cf:r2:init`                   | Create R2 bucket (Wrangler)                           |
| `cf:r2:cors`                   | R2 CORS from `APP_ORIGIN` / `CDN_CORS_ORIGINS`        |
| `sync:cdn`                     | Upload static + WebP to R2                            |
| `sync:cdn:static`              | Static only                                           |
| `typecheck`                    | `tsc --noEmit`                                        |
| `format` / `lint` / `lint:fix` | Biome                                                 |
| `audit:css`                    | Unused CSS classes in `src/`                          |
| `bench:cwv`                    | Playwright CWV: Datastar vs Remix 3 (see below)       |

Load tests → [performance.md](performance.md).

### Core Web Vitals bench

Apples-to-apples Playwright suite (`scripts/bench-cwv.ts`) against **Datastar**, **Remix 3**, and **Next Faster** (`https://next-faster.vercel.app`).

```bash
bunx playwright install chromium   # once
bun run bench:cwv                  # full 3-way suite (desktop + mobile + INP)
bun run bench:cwv -- --skip-next-faster   # 2-way (Datastar vs Remix only)
bun run bench:cwv -- --skip-mobile --skip-inp --runs=3   # quick desktop pass
```

Overrides: `--datastar=`, `--remix=`, `--next-faster=`, `--name-a=`, `--name-b=`, `--name-c=`, `--skip-next-faster`, `--runs=`, `--inp-runs=`, `--json`, or `DATASTAR_URL` / `REMIX_URL` / `NEXT_FASTER_URL` / `BENCH_NAME_*`.

Desktop cold tables include **TTFB / LCP** and **LCP−TTFB**; warm and mobile tables include **TTFB**. To compare post–aggressive critical CSS (`a95e8e80`) against its parent on Fly:

```bash
# Deployed twin: https://starmaster-before-css.fly.dev (commit 38bd3a45, same-origin CSS)
bun run bench:cwv -- --datastar=https://starmaster.fly.dev \
  --remix=https://starmaster-before-css.fly.dev \
  --name-a="After CSS" --name-b="Before CSS" \
  --skip-mobile --skip-inp --runs=3
```

## Seed & images

- Source: `../NextFaster/data/data.sql` if present, else download `data.zip`.
- `SEED_PRODUCT_LIMIT=5000` — spread across subcategories; `FORCE_RESEED=1` to clear catalog.
- Idempotent skip when unchanged; `FORCE_SEED_INDEX=1` / `FORCE_IMAGE_WARM=1` for partial rebuilds.
- `data/originals/` and `data/img-cache/` are gitignored — generate per machine or persist on volume.

| Variable                   | When `false`                                                     |
| -------------------------- | ---------------------------------------------------------------- |
| `SEED_MIRROR_IMAGES`       | No local JPG mirror                                              |
| `WARM_IMAGE_CACHE`         | No WebP during seed (Docker default)                             |

`warm:images` is optional on same-origin (on-demand `/img` works). **Required before CDN upload:** warm then `sync:cdn` — R2 has no on-demand resize.

## CDN vs same-origin

Unset `STATIC_CDN_BASE_URL` and `IMAGE_CDN_BASE_URL` for local/same-origin assets. Set both for R2 custom domain — see **[docs/cloudflare-cdn.md](docs/cloudflare-cdn.md)** (`cf:r2:init` → `cf:r2:cors` → `warm:images` → `sync:cdn`). Docker defaults point at `cdn.starmaster.online`; override or clear in compose/Coolify.

## Docker / Coolify

```bash
docker compose run --rm --service-ports -p 3000:3000 starmaster
```

Expose **3000**; volumes: `starmaster_data` (`/data` — SQLite + `data.zip`), `starmaster_originals`. Set `APP_ORIGIN`. `DATA_DIR=/data` and `DATABASE_PATH=/data/starmaster.db` are set in compose (see `src/lib/paths.ts` for local defaults). Defaults: `AUTO_SEED=true`, background seed on empty volume (`tail -f /data/seed.log`). `FORCE_RESEED=1` for one-off `bun scripts/seed.ts`.

## Fly.io

[`fly.toml`](fly.toml) — single machine in `iad`, `/data` volume (`fly volumes create data -a starmaster --region iad --size 5`). Defaults: `AUTO_SEED=false`, `SEED_MIRROR_IMAGES=false`; CDN env like Docker. Greenfield empty volume: set `AUTO_SEED=true` once, then flip back after seed.
