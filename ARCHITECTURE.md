# Architecture

StarMaster is a **multi-page catalog** (NextFaster-scale SQLite data) with **server-rendered HTML**, **Datastar** (SSE + DOM morph), and **no client router**. Runtime on this branch: **Blood 0.0.28** serves HTTP; **datastar.blood v0.11.0** writes Datastar 1.0.5 events; **SQLite** (WAL) holds catalog, sessions, guest/user carts, and wishlists.

Narrative tour for React/Remix developers: [docs/remix-shaped-guide.md](docs/remix-shaped-guide.md). Live copy with diagrams: `GET /architecture` when the app is running.

## Request routing

`main.blood` boots schema, identifies the session/tab, and dispatches one process:

| Path | Role |
| --- | --- |
| HTML routes | Catalog, product, cart, orders, wishlist, analytics, architecture |
| `/api/*`, `/auth/*` | Search, cart, auth, orders, wishlist, pageview |
| `GET /live` | Long-lived cart, search, wishlist, and history patches |
| `GET /analytics/stream` | Dashboard metrics |
| `GET /img/:key` | On-demand WebP |
| `GET /healthz`, `/healthz/ready` | Liveness and catalog readiness |

Static assets come from `public/` or `STATIC_CDN_BASE_URL`.

## Live topics

Page-local: `search.dropdown`, `cart.feedback`, `wishlist.feedback`. Principal: `cart.badge`, `cart.lines`, `orders.history`, `wishlist.board`.

## Data

- **Catalog seed** — `npm run seed` (`blood run -- seed`)
- **Images** — `/img/:key?w=&q=` via libvips; optional CDN `IMAGE_CDN_BASE_URL`
- **Auth** — HttpOnly session cookie, guest carts keyed by `tab_id`, Argon2id password hashes

## Runtime

| Environment | Command |
| --- | --- |
| Local | `npm run dev` (port **3344** if `PORT` unset) |
| Docker | port **3000**, `/healthz` |
