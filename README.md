# StarMaster

A naive multi-page NextFaster clone built with:

- **Hono** + `hono/html`
- **Bun** (`bun:sqlite`, `Bun.Image`, `Bun.password`)
- **Datastar** (SSE element patches, minimal signals)
- Custom session auth, tab-local anonymous carts, live multi-session cart sync

## Quick start

```bash
bun install
SEED_PRODUCT_LIMIT=5000 bun run seed   # small local seed
PORT=3456 bun run dev                  # default is 3344
```

Open http://localhost:3344 (or whatever `PORT` you set).

Full catalog seed (1M+ products + ~2.5k image mirrors):

```bash
bun run seed
```

Uses `../NextFaster/data/data.sql` when present; otherwise downloads NextFaster's `data.zip`.

## Scripts

| Command | Description |
|---|---|
| `bun run dev` | Watch mode |
| `bun run start` | Production server |
| `bun run seed` | Import catalog + mirror images |
| `bun run typecheck` | `tsc --noEmit` |

## Docker / Coolify

```bash
docker compose up --build
```

Mount a persistent volume at `/data` for SQLite, mirrored originals, and WebP cache.
