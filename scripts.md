# Optional scripts & deploy

Node/Blood tasks from `package.json`. Day-to-day: `dev`, `start`, `seed` — see [README](README.md).

## Commands

| Command                        | Description                                           |
| ------------------------------ | ----------------------------------------------------- |
| `npm run seed`                 | Import catalog into `DATABASE_PATH` (`blood run -- seed`) |
| `npm run warm`                 | WebP cache from originals (`blood run -- warm`)       |
| `npm run precompress:static`   | `.br`/`.gz` under `public/precompressed/`             |
| `npm run cf:r2:init`           | Create R2 bucket (Wrangler)                           |
| `npm run cf:r2:cors`           | R2 CORS from `APP_ORIGIN` / `CDN_CORS_ORIGINS`        |
| `npm run sync:cdn`             | Upload static + WebP to R2                            |
| `npm run sync:cdn:static`      | Static only                                           |
| `npm run audit:css`            | Unused CSS classes                                    |
| `npm run bench:cwv`            | Playwright CWV bench                                  |

Load tests → [performance.md](performance.md). Point k6 at an isolated URL, never the live default.

### Core Web Vitals bench

```bash
npx playwright install chromium   # once
npm run bench:cwv
```

## Docker / Coolify

```bash
docker compose run --rm --service-ports -p 3000:3000 starmaster
```

Expose **3000**; volume `starmaster_data` (`/data` — SQLite + `data.zip` + originals). Set `APP_ORIGIN`. Defaults: `AUTO_SEED=true`, background seed on empty volume (`tail -f /data/seed.log`). `FORCE_RESEED=1` for a one-off `/app/starmaster seed`.

Coolify production remains on `main` / Bun. This branch is the Blood image.

## Fly.io

[`fly.toml`](fly.toml) on this branch describes the Blood process: port 3000, `AUTO_SEED=false`, volume `blood_data`. Follow [docs/blood-rollback.md](docs/blood-rollback.md). Do not mount the original Bun volume, and do not run an app-wide deploy that would replace Machine `8655172f642ed8`.
