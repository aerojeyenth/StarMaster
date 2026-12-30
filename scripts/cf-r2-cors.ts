/**
 * Apply bucket CORS on StarMaster R2 so cross-origin module scripts and dynamic imports work.
 *
 * Uses Wrangler when `CLOUDFLARE_API_TOKEN` is set (recommended — Object Read & Write S3 tokens
 * cannot call PutBucketCors). Falls back to S3 PutBucketCors when only R2 S3 credentials exist.
 *
 * Optional: R2_BUCKET_NAME, CDN_CORS_ORIGINS, APP_ORIGIN
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PutBucketCorsCommand } from "@aws-sdk/client-s3";
import { bucket, corsRules, r2Client, wranglerCors } from "./r2.ts";

const rules = corsRules();

console.log(`[cf-r2-cors] bucket=${bucket}`);
console.log(`[cf-r2-cors] AllowedOrigins: ${rules[0]?.AllowedOrigins.join(", ")}`);

function applyViaWrangler(): boolean {
  const dir = mkdtempSync(join(tmpdir(), "starmaster-r2-cors-"));
  try {
    const file = join(dir, "cors.json");
    writeFileSync(file, JSON.stringify(wranglerCors(rules)));
    const args = ["r2", "bucket", "cors", "set", bucket, "--file", file];
    if (process.argv.includes("--force")) args.push("--force");
    // Let Wrangler display its confirmation prompt and report cancellation.
    const result = spawnSync("wrangler", args, { stdio: "inherit" });
    if (result.error) console.error(result.error.message);
    return result.status === 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function applyViaS3(): Promise<boolean> {
  console.log("[cf-r2-cors] applying via S3 PutBucketCors");
  try {
    await r2Client().send(
      new PutBucketCorsCommand({
        Bucket: bucket,
        CORSConfiguration: { CORSRules: rules },
      }),
    );
    console.log("[cf-r2-cors] CORS configuration applied");
    return true;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`[cf-r2-cors] S3 PutBucketCors failed: ${msg}`);
    return false;
  }
}

function printDashboardFallback(): void {
  console.error(`
[cf-r2-cors] Could not apply CORS automatically.

Option A — API token + wrangler (recommended):
  Create a Cloudflare API token with "Account → R2 → Edit" for this account.
  export CLOUDFLARE_API_TOKEN=...
  npm run cf:r2:cors

Option B — Dashboard:
  R2 → ${bucket} → Settings → CORS policy → paste:

${JSON.stringify(rules, null, 2)}
`);
}

if (process.argv.includes("--dry-run")) {
  console.log(JSON.stringify(wranglerCors(rules), null, 2));
  process.exit(0);
}

const ok = process.env.CLOUDFLARE_API_TOKEN?.trim() ? applyViaWrangler() : await applyViaS3();
if (!ok) {
  printDashboardFallback();
  process.exit(1);
}
