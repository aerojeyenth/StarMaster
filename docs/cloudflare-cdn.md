# Cloudflare CDN (R2 + custom domain)

Hybrid setup: **Coolify** serves HTML, API, auth, and SSE; **Cloudflare R2** behind a proxied custom domain (e.g. `cdn.example.com`) serves static JS/CSS/SVG and pre-warmed WebP images globally (US, Europe, India, and all other Cloudflare edge metros).

## One-time Cloudflare dashboard setup

1. **R2 bucket** — Create `starmaster-assets` (or set `R2_BUCKET_NAME` to match).
2. **R2 API token** — Cloudflare dashboard → R2 → Manage API tokens → create token with **Admin Read & Write** (or Object Read & Write plus permission to edit bucket CORS) on that bucket. Save `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`.
3. **Account ID** — Copy from R2 overview → `CLOUDFLARE_ACCOUNT_ID`.
4. **Public custom domain** — Bucket → Settings → Public access → Connect domain → e.g. `cdn.yourdomain.com`. DNS record must be **proxied** (orange cloud).
5. **Cache rules** (zone that serves the CDN hostname → **Caching** → **Cache Rules** → Create rule):

   **Rule A — static assets**

   - *Name:* `StarMaster static`
   - *When:* URI Path starts with `/static/`
   - *Then:* Cache eligibility → **Eligible for cache**
   - Edge TTL → **Use cache-control header if present**, else **1 year**
   - Browser TTL → **Respect origin** (objects use `Cache-Control: public, max-age=31536000, immutable` from `sync:cdn`)

   **Rule B — product images**

   - *Name:* `StarMaster images`
   - *When:* URI Path starts with `/img/`
   - *Then:* same as Rule A

   **Rule B2 — vendored ESM (legacy absolute `/vendor/*` imports)**

   - *Name:* `StarMaster vendor`
   - *When:* URI Path starts with `/vendor/`
   - *Then:* same as Rule A

   **Rule C — catch-all on CDN host** (optional if the hostname only serves R2):

   - *When:* Hostname equals `cdn.yourdomain.com` and URI Path does not start with `/static/`, `/img/`, or `/vendor/`
   - *Then:* **Bypass cache**

6. **R2 CORS** (required for cross-origin `type="module"` scripts and `import()` from the app origin):

   ```bash
   # Prefer CLOUDFLARE_API_TOKEN (R2 Edit). Object Read & Write S3 keys often cannot set CORS.
   export CLOUDFLARE_API_TOKEN=...
   # Optional: APP_ORIGIN=https://starmaster.89.116.33.105.sslip.io (staging) — merged into allowlist
   bun run cf:r2:cors
   ```

   Verify (staging host must appear in bucket CORS):

   ```bash
   curl -sI -H "Origin: https://starmaster.89.116.33.105.sslip.io" \
     "https://cdn.starmaster.online/static/datastar.js" | grep -i access-control
   # Access-Control-Allow-Origin: https://starmaster.89.116.33.105.sslip.io
   ```

7. **CLI bucket create (optional)** — with `CLOUDFLARE_API_TOKEN` set:

   ```bash
   bun run cf:r2:init
   ```

8. **CDN cache purge after R2 overwrites** — Cache Rules do **not** watch the bucket. With `immutable` and a 1-year TTL from `sync:cdn`, overwriting an object at the same key can leave the **old body at the edge** until TTL expires or you purge. `bun run sync:cdn` purges the zone for URLs it uploaded.

   Create a **custom API token**:

   - Zone → **Cache Purge** → zone that owns the CDN hostname (e.g. `starmaster.online` for `cdn.starmaster.online`)
   - Account → **R2 Edit** (same token as `cf:r2:cors`, if you use one token)

   Copy **Zone ID** from that zone’s overview sidebar → `CLOUDFLARE_ZONE_ID`. Set `CLOUDFLARE_API_TOKEN`, `CDN_PURGE=true` (default). Skip purge with `CDN_PURGE=false` or `bun run sync:cdn -- --no-purge`. R2 S3 keys alone cannot purge; purge uses the Zone API.

Object keys uploaded by `bun run sync:cdn`:

| R2 key | Source |
|--------|--------|
| `static/styles.css` | Minified CSS (same as origin) |
| `static/datastar.js`, `datastar-intl.js`, `theme.js`, `mousedown-nav.js`, `live-connect.js`, `popover.min.js`, `analytics-globe.js`, `wishlist-board.js` | [`public/`](../public/) (see `STATIC_FILES` in [`scripts/sync-r2.ts`](../scripts/sync-r2.ts)) |
| `static/placeholder.svg`, `favicon.svg`, `datastar-rocket-48.png` | [`public/`](../public/) |
| `static/vendor/cobe.mjs`, `vendor/cobe.mjs` | [`public/vendor/cobe.mjs`](../public/vendor/cobe.mjs) (`static/…` for current globe import; root copy for cached `analytics-globe.js` using `/vendor/cobe.mjs`) |
| `static/vendor/sortable.min.js`, `vendor/sortable.min.js` | [`public/vendor/sortable.min.js`](../public/vendor/sortable.min.js) (wishlist board) |
| `img/{key}-w{width}-q{quality}.webp` | `IMAGE_CACHE_DIR` |

Custom domain URL layout (must match env):

```env
STATIC_CDN_BASE_URL=https://cdn.yourdomain.com/static
IMAGE_CDN_BASE_URL=https://cdn.yourdomain.com/img
```

## Application env (Coolify / compose)

| Variable | Service | Purpose |
|----------|---------|---------|
| `STATIC_CDN_BASE_URL` | App | Absolute URLs in HTML for JS/CSS/SVG (Docker default: `https://cdn.starmaster.online/static`) |
| `IMAGE_CDN_BASE_URL` | App | Product image `src` (Docker default: `https://cdn.starmaster.online/img`) |
| `APP_ORIGIN` | App | Unchanged (CSRF) |
| `CLOUDFLARE_ACCOUNT_ID` | Sync job only | R2 S3 endpoint |
| `R2_BUCKET_NAME` | Sync job only | Default `starmaster-assets` |
| `R2_ACCESS_KEY_ID` | Sync job only | Upload credentials |
| `R2_SECRET_ACCESS_KEY` | Sync job only | Upload credentials |
| `CLOUDFLARE_ZONE_ID` | Sync job only | Zone for `cdn.*` (cache purge after upload) |
| `CLOUDFLARE_API_TOKEN` | `cf:r2:*`, sync purge | R2 Edit + Zone Cache Purge |
| `CDN_PURGE` | Sync job only | `false` to skip post-upload purge (default on) |
| `CDN_CORS_ORIGINS` | `cf:r2:cors` only | App origins for R2 `Access-Control-Allow-Origin` (defaults: `APP_ORIGIN` + localhost) |

The **app container does not need** R2 credentials at runtime.

**CSP:** With `STATIC_CDN_BASE_URL` / `IMAGE_CDN_BASE_URL` (Docker default `https://cdn.starmaster.online/...`), [`src/index.ts`](../src/index.ts) allows `https://cdn.starmaster.online` in `script-src`, `style-src`, `img-src`, and `connect-src` via [`cdnAllowedOrigins()`](../src/lib/cdn.ts). `sync:cdn` strips `sourceMappingURL` from uploaded JS (`.map` files are not on R2).

## Deploy order

1. Build image (`precompress:static` runs in Dockerfile).
2. Seed / `bun run warm:images` so `data/img-cache/` has all variants.
3. `bun run cf:r2:cors` once per bucket / when app origins change.
4. `bun run sync:cdn` (R2 env vars + `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_API_TOKEN` with **Cache Purge**). For JS/CSS/SVG only (skip ~31k images): `bun run sync:cdn:static`. Purges edge cache only for objects that were actually uploaded. Image uploads log progress every 500 files and every 30s (`R2_SYNC_PROGRESS_EVERY`, `R2_SYNC_PROGRESS_INTERVAL_MS`).
5. Set `STATIC_CDN_BASE_URL` and `IMAGE_CDN_BASE_URL` on the app service.
6. Redeploy app.

## Verification

```bash
curl -I "https://cdn.yourdomain.com/static/theme.js"
# Repeat request → cf-cache-status: HIT

# After sync changes a file: first request often MISS/EXPIRED, then HIT with new content
bun run sync:cdn:static
curl -sI "https://cdn.yourdomain.com/static/theme.js" | grep -i cf-cache-status

curl -s "https://your-app/..." | grep -E 'cdn\.|styles\.css'
```

- No CSP errors in browser console (CDN origin must be in `script-src`, `style-src`, `img-src`).
- Cart, login, SSE still on app origin (`connect-src 'self'`).

## App code (in repo)

- [`src/lib/cdn.ts`](../src/lib/cdn.ts) — `staticSrc`, `fontSrc`, `cdnAllowedOrigins`, `placeholderSrc`
- **Fonts** — WOFF2 is served from the app (`GET /fonts/*`, long-lived cache), not R2. Minified `styles.css` on the CDN uses absolute `APP_ORIGIN/fonts/…` URLs so font fetches are same-site with HTML and cache reliably in the browser.
- [`src/lib/images.ts`](../src/lib/images.ts) — flat WebP filenames when `IMAGE_CDN_BASE_URL` is set
- [`src/components/layout/document.ts`](../src/components/layout/document.ts) — CDN static URLs; `preconnect` to configured CDN origin(s) when `STATIC_CDN_BASE_URL` / `IMAGE_CDN_BASE_URL` are set
- [`src/index.ts`](../src/index.ts) — CSP allows CDN origin
- [`scripts/sync-r2.ts`](../scripts/sync-r2.ts) — `bun run sync:cdn`
- [`scripts/cf-purge-cache.ts`](../scripts/cf-purge-cache.ts) — zone purge after uploads

Bump `STYLES_CACHE_VERSION` in [`src/lib/styles-cache-version.ts`](../src/lib/styles-cache-version.ts) when CSS changes. HTML links use `styles.css?v=…`; `sync:cdn` purges both the bare CDN path and the current versioned URL so Cloudflare does not keep an old body at `?v=` after R2 overwrites.