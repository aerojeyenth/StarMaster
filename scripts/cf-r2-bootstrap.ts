/**
 * Create the StarMaster R2 bucket via Wrangler (one-time / idempotent).
 *
 * Requires: CLOUDFLARE_API_TOKEN with R2 write, or `wrangler login`.
 * Optional: R2_BUCKET_NAME (default starmaster-assets)
 *
 * Custom domain + cache rules must still be configured in the dashboard — see docs/cloudflare-cdn.md
 */

import { bucket, runWrangler } from "./r2.ts";

console.log(`[cf-r2-bootstrap] bucket=${bucket}`);

if (process.argv.includes("--dry-run")) {
  console.log(`[cf-r2-bootstrap] dry-run: wrangler r2 bucket create ${bucket}`);
  process.exit(0);
}

const create = runWrangler(["r2", "bucket", "create", bucket]);
if (create.ok) {
  console.log(`[cf-r2-bootstrap] created bucket "${bucket}"`);
} else if (/already exists/i.test(create.output)) {
  console.log(`[cf-r2-bootstrap] bucket "${bucket}" already exists`);
} else {
  console.error(create.output || "[cf-r2-bootstrap] wrangler r2 bucket create failed");
  console.error(
    "[cf-r2-bootstrap] set CLOUDFLARE_API_TOKEN or run `npx wrangler login`, then retry",
  );
  process.exit(1);
}

const list = runWrangler(["r2", "bucket", "list"]);
if (list.ok) {
  console.log(list.output.trim());
}

console.log(`
[cf-r2-bootstrap] Manual steps (dashboard):
  1. R2 → "${bucket}" → Settings → Public access → Connect domain (e.g. cdn.yourdomain.com), DNS proxied (orange cloud).
  2. Zone → Caching → Cache Rules — add rules for paths /static/* and /img/* on the CDN host (see docs/cloudflare-cdn.md).
  3. Create R2 S3 API token → R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / CLOUDFLARE_ACCOUNT_ID.
  4. npm run cf:r2:cors (R2 Edit token) — R2 CORS for cross-origin module scripts
  5. npm run warm:images && npm run sync:cdn
  6. Set STATIC_CDN_BASE_URL and IMAGE_CDN_BASE_URL on the app.
`);
