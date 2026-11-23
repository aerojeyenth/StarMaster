/**
 * Apply bucket CORS on StarMaster R2 so cross-origin module scripts and dynamic imports work.
 *
 * Uses Wrangler when `CLOUDFLARE_API_TOKEN` is set (recommended — Object Read & Write S3 tokens
 * cannot call PutBucketCors). Falls back to S3 PutBucketCors when only R2 S3 credentials exist.
 *
 * Optional: R2_BUCKET_NAME, CDN_CORS_ORIGINS, APP_ORIGIN
 */

import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PutBucketCorsCommand, S3Client } from "@aws-sdk/client-s3";
import { cdnCorsAllowedOrigins } from "../src/lib/cdn";

function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`[cf-r2-cors] missing ${name}`);
    process.exit(1);
  }
  return v;
}

const bucket = process.env.R2_BUCKET_NAME?.trim() || "starmaster-assets";
const allowedOrigins = cdnCorsAllowedOrigins();

const corsRules = [
  {
    AllowedOrigins: allowedOrigins,
    AllowedMethods: ["GET", "HEAD"],
    AllowedHeaders: ["*"],
    ExposeHeaders: ["ETag", "Content-Length", "Content-Type"],
    MaxAgeSeconds: 86_400,
  },
];

console.log(`[cf-r2-cors] bucket=${bucket}`);
console.log(`[cf-r2-cors] AllowedOrigins: ${allowedOrigins.join(", ")}`);

function applyViaWrangler(): boolean {
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!apiToken) return false;

  const dir = mkdtempSync(join(tmpdir(), "starmaster-r2-cors-"));
  const file = join(dir, "cors.json");
  writeFileSync(file, `${JSON.stringify(corsRules, null, 2)}\n`, "utf-8");

  console.log("[cf-r2-cors] applying via wrangler (CLOUDFLARE_API_TOKEN)");
  const result = spawnSync(
    "bunx",
    ["wrangler", "r2", "bucket", "cors", "set", bucket, "--file", file],
    {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    },
  );
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");
  if (result.status !== 0) {
    console.error(output || "[cf-r2-cors] wrangler r2 bucket cors set failed");
    return false;
  }
  if (output.trim()) console.log(output.trim());
  return true;
}

async function applyViaS3(): Promise<boolean> {
  const accountId = requireEnv("CLOUDFLARE_ACCOUNT_ID");
  const accessKeyId = requireEnv("R2_ACCESS_KEY_ID");
  const secretAccessKey = requireEnv("R2_SECRET_ACCESS_KEY");

  const client = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });

  console.log("[cf-r2-cors] applying via S3 PutBucketCors");
  try {
    await client.send(
      new PutBucketCorsCommand({
        Bucket: bucket,
        CORSConfiguration: { CORSRules: corsRules },
      }),
    );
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
  bun run cf:r2:cors

Option B — Dashboard:
  R2 → ${bucket} → Settings → CORS policy → paste:

${JSON.stringify(corsRules, null, 2)}
`);
}

let ok = false;
if (process.env.CLOUDFLARE_API_TOKEN?.trim()) {
  ok = applyViaWrangler();
} else {
  const hasS3 =
    process.env.CLOUDFLARE_ACCOUNT_ID?.trim() &&
    process.env.R2_ACCESS_KEY_ID?.trim() &&
    process.env.R2_SECRET_ACCESS_KEY?.trim();
  if (hasS3) {
    ok = await applyViaS3();
  } else {
    console.error("[cf-r2-cors] set CLOUDFLARE_API_TOKEN or R2 S3 credentials");
  }
}

if (!ok) {
  printDashboardFallback();
  process.exit(1);
}

console.log("[cf-r2-cors] CORS configuration applied");
