# Architecture

StarMaster is a **multi-page catalog** (NextFaster-scale SQLite data) with **server-rendered HTML**, **Datastar** (SSE + DOM morph), and **no client router**. Runtime: **Bun** serves a **Hono** app; **SQLite** (WAL) holds catalog, sessions, guest/user carts, and wishlists.

Narrative tour for React/Remix developers: [docs/remix-shaped-guide.md](docs/remix-shaped-guide.md). Live copy with diagrams: `GET /architecture` when the app is running.

## Request routing

`src/index.ts` mounts four Hono sub-apps on one process:

| Mount | Module                         | Role                                                       |
| ----- | ------------------------------ | ---------------------------------------------------------- |
| `/`   | `src/routes/pages.ts`          | HTML pages via `renderPage` + `src/pages/<route>/` modules |
| `/`   | `src/routes/api/`              | Search, cart, auth, orders, wishlist, images, health       |
| `/`   | `src/routes/live.ts`           | Long-lived `GET /live` (cart, search, wishlist board, …)   |
| `/`   | `src/routes/analytics-live.ts` | `GET /analytics/stream` (dashboard metrics)                |

Static assets: `src/app/static-assets.ts` (same-origin or CDN URLs from `STATIC_CDN_BASE_URL`).

## Page modules (Remix-shaped)

Each route under `src/pages/<name>/` typically exports a `PageModule` (`loader`, `meta`, `page`) consumed by `src/app/page-response.ts`.

| Path                                        | Module                                           |
| ------------------------------------------- | ------------------------------------------------ |
| `/`                                         | `home` (shows seeding UI until catalog is ready) |
| `/:collection`                              | `collection`                                     |
| `/products/:category`                       | `category`                                       |
| `/products/:category/:subcategory`          | `subcategory`                                    |
| `/products/:category/:subcategory/:product` | `product`                                        |
| `/order`, `/order-history`                  | cart checkout & history                          |
| `/wishlist`                                 | registered-user Kanban board                     |
| `/analytics`, `/architecture`               | ops / docs pages                                 |

Shared chrome: `src/components/layout/document.ts` (`layout()`).

## Auth & identity

- **Sessions** — HTTP-only cookie; `POST /auth/login`, `/auth/signup`, `/auth/logout` in `src/routes/api/auth-routes.ts`.
- **Guests** — `tab_id` cookie; cart rows keyed by guest user until login merges into a registered account.
- **CSRF** — `APP_ORIGIN` (and related env) for production; see `.env.example`.

## Live updates (`GET /live`)

Topic bundles are defined in `src/lib/live-profile.ts` (`liveProfile` on layout). Principal topics include `cart.badge`, `cart.lines`, `cart.feedback`, `orders.history`, `wishlist.board`, `wishlist.feedback`, plus page-local `search.dropdown`. Mutations in `src/routes/api/*` publish patches via `src/lib/datastar.ts` (`liveBus`).

## Data & images

- **DB** — `DATABASE_PATH` (default under `DATA_DIR` or `./data`).
- **Catalog seed** — `bun run seed` (`scripts/seed.ts`); Docker can `AUTO_SEED` in the background (`docker-entrypoint.sh`).
- **Images** — originals under `ORIGINALS_DIR`; HTML uses `IMAGE_CDN_BASE_URL` when set, else on-demand `GET /img/...` (no server disk cache). `IMAGE_CACHE_DIR` is only for `warm:images` → R2 upload.

## Deploy surfaces

| Target           | Config                                                           |
| ---------------- | ---------------------------------------------------------------- |
| Local            | `bun run dev` (default port **3344** if `PORT` unset)            |
| Docker / Coolify | `Dockerfile`, `docker-compose.yml` (port **3000**, CDN defaults) |
| Fly.io           | `fly.toml` (volume at `/data`)                                   |
| Static CDN       | Cloudflare R2 — [docs/cloudflare-cdn.md](docs/cloudflare-cdn.md) |

## Related docs

| Topic                      | File                                                     |
| -------------------------- | -------------------------------------------------------- |
| Scripts, seed, Docker, Fly | [scripts.md](scripts.md)                                 |
| `/healthz/perf`, k6        | [performance.md](performance.md)                         |
| R2 / CDN                   | [docs/cloudflare-cdn.md](docs/cloudflare-cdn.md)         |
| Remix mental model         | [docs/remix-shaped-guide.md](docs/remix-shaped-guide.md) |
