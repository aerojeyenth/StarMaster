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
 */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { isValidWebpCacheName } from "../src/lib/image-transform";
import { getMinifiedStylesCss, MINIFIED_STYLESHEETS } from "../src/lib/minified-styles";
import { IMAGE_CACHE_DIR } from "../src/lib/paths";
import { cdnPurgeEnabled, purgeCdnUrls, r2KeysToCdnUrls } from "./cf-purge-cache";

const CACHE_CONTROL = "public, max-age=31536000, immutable";

const STATIC_FILES = [
  "datastar.js",
  "datastar-persist-scroll.js",
  "datastar-intl.js",
  "theme.js",
  "mousedown-nav.js",
  "popover.min.js",
  "analytics-globe.js",
  "wishlist-board.js",
  "placeholder.svg",
  "datastar-rocket-48.png",
  "favicon.svg",
] as const;

/** Vendored ESM deps imported by static JS (e.g. analytics-globe → cobe). */
const STATIC_VENDOR_FILES = ["vendor/cobe.mjs", "vendor/sortable.min.js"] as const;

const PUBLIC = join(import.meta.dir, "../public");

const CONTENT_TYPES: Record<string, string> = {
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function md5Hex(bytes: Uint8Array): string {
  return createHash("md5").update(bytes).digest("hex");
}

function contentTypeFor(name: string): string {
  const ext = name.includes(".") ? `.${name.split(".").pop()}` : "";
  return (CONTENT_TYPES as Record<string, string>)[ext] ?? "application/octet-stream";
}

/** Drop `sourceMappingURL` from JS uploaded to R2 (maps are not synced; avoids CDN fetch + CSP noise). */
function stripSourceMapDirective(bytes: Uint8Array): Uint8Array {
  const text = new TextDecoder().decode(bytes);
  const stripped = text.replace(/\n?\/\/# sourceMappingURL=\S+\s*$/m, "");
  if (stripped === text) return bytes;
  return new Uint8Array(Buffer.from(stripped, "utf-8"));
}

function requireEnv(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`[sync-r2] missing ${name}`);
    process.exit(1);
  }
  return v;
}

const accountId = requireEnv("CLOUDFLARE_ACCOUNT_ID");
const accessKeyId = requireEnv("R2_ACCESS_KEY_ID");
const secretAccessKey = requireEnv("R2_SECRET_ACCESS_KEY");
const bucket = process.env.R2_BUCKET_NAME?.trim() || "starmaster-assets";

const client = new S3Client({
  region: "auto",
  endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId, secretAccessKey },
});

async function remoteEtag(key: string): Promise<string | undefined> {
  try {
    const out = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return out.ETag?.replace(/"/g, "");
  } catch {
    return undefined;
  }
}

async function putIfChanged(
  key: string,
  body: Uint8Array,
  contentType: string,
): Promise<"put" | "skip"> {
  const localEtag = md5Hex(body);
  const remote = await remoteEtag(key);
  if (remote === localEtag) return "skip";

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
  let put = 0;
  let skip = 0;
  let fail = 0;
  const putKeys: string[] = [];

  for (const stylesheet of MINIFIED_STYLESHEETS) {
    try {
      const { body } = await getMinifiedStylesCss(stylesheet);
      const key = `static/${stylesheet}`;
      const result = await putIfChanged(key, body, "text/css; charset=utf-8");
      if (result === "put") {
        put++;
        putKeys.push(key);
      } else skip++;
    } catch (error) {
      fail++;
      console.error(`[sync-r2] ${stylesheet}:`, error);
    }
  }

  for (const name of STATIC_FILES) {
    const path = join(PUBLIC, name);
    try {
      const raw = readFileSync(path);
      const body = name.endsWith(".js")
        ? stripSourceMapDirective(new Uint8Array(raw))
        : new Uint8Array(raw);
      const key = `static/${name}`;
      const result = await putIfChanged(key, body, contentTypeFor(name));
      if (result === "put") {
        put++;
        putKeys.push(key);
      } else skip++;
    } catch (error) {
      fail++;
      console.error(`[sync-r2] ${name}:`, error);
    }
  }

  for (const rel of STATIC_VENDOR_FILES) {
    const path = join(PUBLIC, rel);
    const base = rel.split("/").pop() ?? rel;
    try {
      const raw = readFileSync(path);
      const body = base.endsWith(".mjs")
        ? stripSourceMapDirective(new Uint8Array(raw))
        : new Uint8Array(raw);
      const contentType = contentTypeFor(base);
      /** `static/…` for relative imports; root `vendor/…` for legacy absolute `/vendor/*` fetches. */
      const keys = [`static/${rel}`, rel] as const;
      for (const key of keys) {
        const result = await putIfChanged(key, body, contentType);
        if (result === "put") {
          put++;
          putKeys.push(key);
        } else skip++;
      }
    } catch (error) {
      fail++;
      console.error(`[sync-r2] ${rel}:`, error);
    }
  }

  const fontsDir = join(PUBLIC, "fonts");
  try {
    for (const name of readdirSync(fontsDir)) {
      if (!name.endsWith(".woff2")) continue;
      try {
        const body = new Uint8Array(readFileSync(join(fontsDir, name)));
        const key = `static/fonts/${name}`;
        const result = await putIfChanged(key, body, contentTypeFor(name));
        if (result === "put") {
          put++;
          putKeys.push(key);
        } else skip++;
      } catch (error) {
        fail++;
        console.error(`[sync-r2] fonts/${name}:`, error);
      }
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      fail++;
      console.error("[sync-r2] fonts:", error);
    }
  }

  logResult("static", put, skip, fail);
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
  } catch {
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

const args = new Set(process.argv.slice(2));
const staticOnly = args.has("--static-only");
const imagesOnly = args.has("--images-only");
if (staticOnly && imagesOnly) {
  console.error("[sync-r2] use at most one of --static-only, --images-only");
  process.exit(1);
}

const runStatic = !imagesOnly;
const runImages = !staticOnly;

console.log(
  `[sync-r2] bucket=${bucket} account=${accountId}${staticOnly ? " (static only)" : imagesOnly ? " (images only)" : ""}`,
);

const argv = process.argv.slice(2);
const putKeys: string[] = [];
let fails = 0;
if (runStatic) {
  const result = await syncStatic();
  fails += result.fail;
  putKeys.push(...result.putKeys);
}
if (runImages) {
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
