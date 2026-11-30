# Code tour for React / Remix developers

StarMaster is a multi-page app (MPA) on **Hono** + **Bun** + **Datastar**. If you know Remix or React Router v7, this map shows where familiar ideas live.

## Remix ↔ StarMaster

| Remix / RR7 | StarMaster | Typical path |
|-------------|------------|--------------|
| `root.tsx` | Document shell (header, sidebar, scripts) | `src/components/layout/document.ts` → `layout()` |
| `loader` | Page data + metadata before HTML | `src/pages/<route>/loader.ts` |
| default export (page) | Server HTML for the main content | `src/pages/<route>/page.ts` |
| `action` | POST handlers (mutations) | `src/routes/api/*.ts` (cart, auth, orders, wishlist, …) |
| Resource route (SSE) | Live cart / search patches | `src/routes/live.ts`, `src/routes/analytics-live.ts` |
| Client state | `data-signals` + SSE morphs | Datastar attributes in components |

## Request flow

1. **GET** a page → Hono route in `src/routes/pages.ts` (or a thin registry) calls `renderPage(c, module)`.
2. **Loader** runs DB reads and returns typed data.
3. **Meta** sets title, description, live profile, sidebar flags.
4. **Page** renders `hono/html` for the body; **layout** wraps it in a full document.
5. **POST** `/api/cart/*`, `/api/wishlist/*`, `/auth/*` → like Remix actions; responses are 204, redirect, or Datastar SSE patches.
6. **GET** `/live` → SSE stream; server pushes HTML fragments when cart or search changes.

## Where to start reading

1. [`src/pages/home/`](../src/pages/home/) — loader + page + module export (Remix-shaped).
2. [`src/components/cart/cart-badge.ts`](../src/components/cart/cart-badge.ts) — small “component” returning HTML.
3. [`src/lib/datastar.ts`](../src/lib/datastar.ts) — SSE fan-out (`liveBus`).
4. [`src/pages/architecture/`](../src/pages/architecture/) — narrative comparison with React/Next.

## Datastar vs React client state

- **Search dropdown**: `data-on:input__debounce` + `@get('/api/search')`; server patches `#search-results`.
- **Cart badge**: SSR count in layout; `GET /live` subscribes to `cart.badge` topic; mutations call `publishCartPrincipalUpdate`.
- **Wishlist board**: SSR on `/wishlist` for signed-in users; `wishlist.board` on `/live`; product toggles use `wishlist.feedback` (page-local) and `POST /api/wishlist/*`.
- **Forms (login)**: POST returns SSE element patches on HTTP 200 so Datastar can morph errors in place.

No npm client bundle, no hydration tree—only one runtime script (`datastar.js`) plus optional plugins (`datastar-intl`, persist-scroll).

## Adding a route

1. Create `src/pages/<name>/page.ts`, `loader.ts`, `index.ts` exporting a `PageModule`.
2. Register `pages.get("/path", (c) => renderPage(c, nameModule))` in `src/routes/pages.ts`.
3. Add POST handlers in `src/routes/api/` if the page mutates server state.
4. Run `bun run typecheck` and `bun run lint:fix`.

## Formatting

TypeScript and `html` tagged templates use **[Biome](https://biomejs.dev)** (`bun run lint:fix`). Prefer extracting subcomponents over formatting raw HTML as a separate language.