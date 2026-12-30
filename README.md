# StarMaster

Multi-page NextFaster-style catalog: **Blood** HTTP server, **SQLite** (WAL, FTS5), **Datastar** (SSE + signals), session auth, guest carts, and a registered-user **wishlist** board (`/wishlist`).

This branch (`blood-lang`) is the Blood rewrite. `main` remains the Bun/Hono implementation. Coolify stays on `main`. Fly cutover is documented in [docs/blood-rollback.md](docs/blood-rollback.md).

## Quick start

```bash
# Blood 0.0.28, plus system SQLite, libsodium, libvips, curl, and unzip
npm install
cp .env.example .env    # optional
npm run seed            # full catalog (~1M products); see scripts.md for limits
npm run dev             # default http://localhost:3344 (PORT unset)
```

- `.env.example` uses `PORT=3000` (Docker); leave `PORT` unset for **3344** locally.
- Local `AUTO_SEED=false` — seed manually. Originals under `data/originals/`; product images served from CDN or on-demand `/img`.
- Small catalog: `SEED_PRODUCT_LIMIT=5000 npm run seed`
- Blood writes `data/blood.db` unless `DATABASE_PATH` is set. Do not reuse a Bun database.

## Docs

| Topic                                        | File                                                      |
| -------------------------------------------- | --------------------------------------------------------- |
| **Architecture** (stack, routes, live SSE)   | [ARCHITECTURE.md](ARCHITECTURE.md) · also `/architecture` |
| **Code tour for React / Remix devs**         | [docs/remix-shaped-guide.md](docs/remix-shaped-guide.md)  |
| Seed, warm, CDN, Docker, Fly, lint/typecheck | [scripts.md](scripts.md)                                  |
| Fly Blood staging and Bun rollback           | [docs/blood-rollback.md](docs/blood-rollback.md)          |
| `/healthz/perf`, analytics, k6               | [performance.md](performance.md)                          |
| Cloudflare R2 setup                          | [docs/cloudflare-cdn.md](docs/cloudflare-cdn.md)          |
| k6 scenarios & thresholds                    | [loadtest/README.md](loadtest/README.md)                  |

**Run:** `npm run dev` · `npm start` · `npm run seed` (catalog) · `npm run warm` (WebP cache)
