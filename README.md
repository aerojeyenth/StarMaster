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

Uses `../NextFaster/data/data.sql` when present; otherwise downloads NextFaster's `data.zip`.

## Scripts

| Command             | Description                    |
| ------------------- | ------------------------------ |
| `bun run dev`       | Watch mode                     |
| `bun run start`     | Production server              |
| `bun run seed`      | Import catalog + mirror images |
| `bun run typecheck` | `tsc --noEmit`                 |

## Docker / Coolify

Compose uses `expose: 3000` (no host port bind) so Coolify’s proxy can route traffic without fighting over `0.0.0.0:3000`.

```bash
# Local: publish the port yourself
docker compose run --rm --service-ports -p 3000:3000 starmaster
# or
docker build -t starmaster . && docker run --rm -p 3000:3000 -v starmaster_data:/data starmaster
```

In Coolify (Docker Compose resource):

- Port / expose **3000**, persistent volume on `/data`
- Set `APP_ORIGIN` to the public origin (`https://your-host`). A trailing slash is fine
- `SEED_MIRROR_IMAGES=false` (compose default). Catalog images are the dump's public blob URLs, so the site does not download ~1M files onto the volume
- Full catalog seeds in the background. A restart resumes empty tables and does not wipe rows already imported. `meta.seeded_at` is written after the SQL import and indexes, not after image downloads
- Optional: set `SEED_PRODUCT_LIMIT` in Coolify to cap product count
- Watch progress: `tail -f /data/seed.log` inside the container
- To throw away the volume's catalog and import again: `FORCE_RESEED=1` on a one-off `bun scripts/seed.ts`
