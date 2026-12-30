/**
 * Upload bundled static assets and pre-warmed WebP images to Cloudflare R2.
 *
 * Requires: CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 * Optional: R2_BUCKET_NAME (default starmaster-assets), IMAGE_CACHE_DIR, DATA_DIR
 *
 * Flags:
 *   --static-only  JS/CSS/SVG under static/ (no img/)
 *   --images-only  WebP cache under img/ (no static/)
 *   --no-purge     Skip Cloudflare zone purge after uploads (see CDN_PURGE)
 *   --dry-run      Validate files and list keys locally, without contacting R2 or Cloudflare
 */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import {
  assetBytes,
  cdnAssets,
  contentTypeFor,
  IMAGE_CACHE_DIR,
  isValidWebpCacheName,
  staticKeys,
} from "./assets.ts";
import { cdnPurgeEnabled, purgeCdnUrls, r2KeysToCdnUrls } from "./cf-purge-cache.ts";
import { bucket, r2Client } from "./r2.ts";

const CACHE_CONTROL = "public, max-age=31536000, immutable";

const argv = process.argv.slice(2);
const staticOnly = argv.includes("--static-only");
const imagesOnly = argv.includes("--images-only");
for (const arg of argv) {
  if (!["--static-only", "--images-only", "--no-purge", "--dry-run"].includes(arg)) {
    throw new Error(`[sync-r2] unknown argument: ${arg}`);
  }
}
if (staticOnly && imagesOnly) {
  throw new Error("[sync-r2] use at most one of --static-only, --images-only");
}
const client = argv.includes("--dry-run") ? undefined : r2Client();

async function putIfChanged(
  key: string,
  body: Uint8Array,
  contentType: string,
): Promise<"put" | "skip"> {
  if (!client) {
    console.log(`[sync-r2] dry-run ${key} (${body.byteLength} bytes, ${contentType})`);
    return "skip";
  }
  const localEtag = createHash("md5").update(body).digest("hex");
  try {
    const remote = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    if (remote.ETag?.replace(/"/g, "") === localEtag) return "skip";
  } catch (error) {
    // Only a missing object is safe to treat as a cache miss.
    if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode !== 404) {
      throw error;
    }
  }

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: CACHE_CONTROL,
    }),
  );
  return "put";
}

function logResult(prefix: string, put: number, skip: number, fail: number) {
  console.log(`[sync-r2] ${prefix}: uploaded=${put}, skipped=${skip}, failed=${fail}`);
}

type SyncSectionResult = { fail: number; putKeys: string[] };

async function syncStatic(): Promise<SyncSectionResult> {
  let skip = 0;
  let fail = 0;
  const putKeys: string[] = [];

  for (const name of cdnAssets()) {
    try {
      const body = assetBytes(name, "cdn");
      for (const key of staticKeys(name)) {
        const result = await putIfChanged(key, body, contentTypeFor(name));
        if (result === "put") putKeys.push(key);
        else skip++;
      }
    } catch (error) {
      fail++;
      console.error(`[sync-r2] ${name}:`, error);
    }
  }

  logResult("static", putKeys.length, skip, fail);
  return { fail, putKeys };
}

function logImgProgress(
  processed: number,
  total: number,
  put: number,
  skip: number,
  fail: number,
): void {
  const pct = total > 0 ? ((processed / total) * 100).toFixed(1) : "100.0";
  console.log(
    `[sync-r2] img progress: ${processed}/${total} (${pct}%) uploaded=${put} skipped=${skip} failed=${fail}`,
  );
}

async function syncImages(): Promise<SyncSectionResult> {
  let put = 0;
  let skip = 0;
  let fail = 0;
  const putKeys: string[] = [];

  let names: string[];
  try {
    names = readdirSync(IMAGE_CACHE_DIR).filter((n) => isValidWebpCacheName(n));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    console.warn(`[sync-r2] no image cache at ${IMAGE_CACHE_DIR} — skipping img/`);
    return { fail: 0, putKeys };
  }

  const total = names.length;
  const concurrency = Math.max(1, Number(process.env.R2_SYNC_CONCURRENCY ?? 8));
  const progressEvery = Math.max(1, Number(process.env.R2_SYNC_PROGRESS_EVERY ?? 500));
  const progressIntervalMs = Math.max(
    0,
    Number(process.env.R2_SYNC_PROGRESS_INTERVAL_MS ?? 30_000),
  );

  console.log(
    `[sync-r2] img: syncing ${total} files from ${IMAGE_CACHE_DIR} (concurrency=${concurrency})`,
  );
  if (total === 0) {
    logResult("img (0 files)", put, skip, fail);
    return { fail, putKeys };
  }

  let index = 0;
  let processed = 0;
  logImgProgress(0, total, put, skip, fail);

  const progressTimer =
    progressIntervalMs > 0
      ? setInterval(() => {
          logImgProgress(processed, total, put, skip, fail);
        }, progressIntervalMs)
      : undefined;

  async function worker(): Promise<void> {
    for (;;) {
      const i = index++;
      if (i >= names.length) return;
      const name = names[i];
      if (!name) continue;
      const path = join(IMAGE_CACHE_DIR, name);
      try {
        const st = statSync(path);
        if (!st.isFile() || st.size === 0) {
          processed++;
          if (processed % progressEvery === 0 || processed === total) {
            logImgProgress(processed, total, put, skip, fail);
          }
          continue;
        }
        const body = new Uint8Array(readFileSync(path));
        const key = `img/${name}`;
        const result = await putIfChanged(key, body, "image/webp");
        if (result === "put") {
          put++;
          putKeys.push(key);
        } else skip++;
      } catch (error) {
        fail++;
        if (fail <= 20) console.error(`[sync-r2] ${name}:`, error);
      }
      processed++;
      if (processed % progressEvery === 0 || processed === total) {
        logImgProgress(processed, total, put, skip, fail);
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  } finally {
    if (progressTimer) clearInterval(progressTimer);
  }

  logResult(`img (${total} files)`, put, skip, fail);
  return { fail, putKeys };
}

console.log(
  `[sync-r2] bucket=${bucket}${staticOnly ? " (static only)" : imagesOnly ? " (images only)" : ""}`,
);

const putKeys: string[] = [];
let fails = 0;
if (!imagesOnly) {
  const result = await syncStatic();
  fails += result.fail;
  putKeys.push(...result.putKeys);
}
if (!staticOnly) {
  const result = await syncImages();
  fails += result.fail;
  putKeys.push(...result.putKeys);
}
if (fails > 0) {
  process.exit(1);
}

if (putKeys.length > 0 && cdnPurgeEnabled(argv)) {
  const urls = r2KeysToCdnUrls(putKeys);
  if (urls.length > 0) {
    console.log(`[sync-r2] purging ${urls.length} cdn url(s) after upload`);
    await purgeCdnUrls(urls);
  }
} else if (putKeys.length > 0) {
  console.log(
    `[sync-r2] skipping cache purge (${putKeys.length} upload(s); use CDN_PURGE or omit --no-purge)`,
  );
}

console.log("[sync-r2] done");
