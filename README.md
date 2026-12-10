# StarMaster

Multi-page NextFaster-style catalog: **Hono** + `hono/html`, **Bun** (SQLite, images, passwords), **Datastar** (SSE + signals), session auth, server-side guest carts, registered-user **wishlist** board (`/wishlist`).

## Code style

TypeScript and `hono/html` templates are formatted with [Biome](https://biomejs.dev) (line width 100). Use the Biome VS Code/Cursor extension with format on save, or run `bun run lint:fix` before committing.

## Quick start

```bash
bun install
cp .env.example .env    # optional
bun run seed            # full catalog (~1M products); see scripts.md for limits
bun run dev             # default http://localhost:3344 (PORT unset)
```

- `.env.example` uses `PORT=3000` (Docker); leave `PORT` unset for **3344** locally.
- Local `AUTO_SEED=false` — seed manually. Originals under `data/originals/` (gitignored); product images served from CDN or on-demand `/img`.
- Small catalog: `SEED_PRODUCT_LIMIT=5000 bun run seed`

## Docs

| Topic                                        | File                                                      |
| -------------------------------------------- | --------------------------------------------------------- |
| **Architecture** (stack, routes, live SSE)   | [ARCHITECTURE.md](ARCHITECTURE.md) · also `/architecture` |
| **Code tour for React / Remix devs**         | [docs/remix-shaped-guide.md](docs/remix-shaped-guide.md)  |
| Seed, warm, CDN, Docker, Fly, lint/typecheck | [scripts.md](scripts.md)                                  |
| `/healthz/perf`, analytics, k6               | [performance.md](performance.md)                          |
| Cloudflare R2 setup                          | [docs/cloudflare-cdn.md](docs/cloudflare-cdn.md)          |
| k6 scenarios & thresholds                    | [loadtest/README.md](loadtest/README.md)                  |

**Run:** `bun run dev` (watch) · `bun run start` (prod) · `bun run seed` (catalog + mirror)
