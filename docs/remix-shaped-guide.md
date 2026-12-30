# Code tour for React / Remix developers

StarMaster is a multi-page app (MPA) on **Blood** + **Datastar**. If you know Remix or React Router v7, this map shows where familiar ideas live.

## Remix ↔ StarMaster

| Remix / RR7 | StarMaster | Typical path |
|-------------|------------|--------------|
| `root.tsx` | Document shell (header, sidebar, scripts) | `layout.blood` |
| `loader` | Page data + metadata before HTML | catalog/commerce loaders in `catalog.blood` and `commerce.blood` |
| default export (page) | Server HTML for the main content | `catalog.blood`, `commerce.blood`, `orders.blood`, `wishlist.blood` |
| `action` | POST handlers (mutations) | `commerce.blood`, `orders.blood`, `wishlist.blood`, `main.blood` |
| Resource route (SSE) | Live cart / search patches | `live.blood`, `analytics.blood` |
| Client state | `data-signals` + SSE morphs | Datastar attributes in templates |

## Request flow

1. **GET** a page → `main.blood` dispatches to the matching Blood handler.
2. The handler reads SQLite and builds page data.
3. Layout metadata sets title, description, live profile, sidebar flags.
4. The handler renders HTML; **layout** wraps it in a full document.
5. **POST** `/api/cart/*`, `/api/wishlist/*`, `/auth/*` → like Remix actions; responses are 204, redirect, or Datastar SSE patches.
6. **GET** `/live` → SSE stream; server pushes HTML fragments when cart or search changes.

## Where to start reading

1. [`main.blood`](../main.blood) — boot, identity, routing.
2. [`catalog.blood`](../catalog.blood) — home, collection, category, product pages.
3. [`live.blood`](../live.blood) — SSE fan-out.
4. [`architecture.blood`](../architecture.blood) — narrative comparison with React/Next.

## Datastar vs React client state

- **Search dropdown**: `data-on:input__debounce` + `@get('/api/search')`; server patches `#search-results`.
- **Cart badge**: SSR count in layout; `GET /live` subscribes to `cart.badge` topic; mutations publish `cart.badge`.
- **Wishlist board**: SSR on `/wishlist` for signed-in users; `wishlist.board` on `/live`; product toggles use `wishlist.feedback` (page-local) and `POST /api/wishlist/*`.
- **Forms (login)**: POST returns SSE element patches on HTTP 200 so Datastar can morph errors in place.

No npm client bundle, no hydration tree—only one runtime script (`datastar.js`) plus optional plugins (`datastar-intl`, persist-scroll).

## Adding a route

1. Add a Blood handler that returns HTML or an API reply.
2. Dispatch the path from `main.blood`.
3. Add POST handlers in the matching module if the page mutates server state.
4. Run `npm run check` and `npm run lint:fix`.

## Formatting

Blood sources are checked with `blood check` / `blood lint`. Node tooling (`scripts/`, `tests/`) uses **[Biome](https://biomejs.dev)** (`npm run lint:fix`).
