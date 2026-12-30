/**
 * Purge Cloudflare zone cache for CDN URLs after R2 uploads.
 *
 * Requires: CLOUDFLARE_API_TOKEN (Zone → Cache Purge), CLOUDFLARE_ZONE_ID
 * Optional: STATIC_CDN_BASE_URL, IMAGE_CDN_BASE_URL, CDN_PURGE_BATCH_SIZE
 * Standalone: npm run cf:purge -- [--dry-run] static/styles.css img/<cache-name>
 */

import { MINIFIED_STYLESHEETS, STYLES_CACHE_VERSION } from "./assets.ts";

const VERSIONED_STATIC_CSS = new Set(MINIFIED_STYLESHEETS.map((name) => `static/${name}`));

const STARMASTER_CDN_ORIGIN = "https://cdn.starmaster.online";

/** Map an R2 object key to the public custom-domain URL clients fetch. */
export function r2KeyToCdnUrl(key: string): string | undefined {
  if (key.startsWith("static/")) {
    const staticBase = process.env.STATIC_CDN_BASE_URL?.trim() || `${STARMASTER_CDN_ORIGIN}/static`;
    const name = key.slice("static/".length);
    return `${staticBase.replace(/\/+$/, "")}/${name}`;
  }
  if (key.startsWith("img/")) {
    const imageBase = process.env.IMAGE_CDN_BASE_URL?.trim() || `${STARMASTER_CDN_ORIGIN}/img`;
    const name = key.slice("img/".length);
    return `${imageBase.replace(/\/+$/, "")}/${name}`;
  }
  if (key.startsWith("vendor/")) {
    return `${STARMASTER_CDN_ORIGIN}/${key}`;
  }
  return undefined;
}

export function r2KeysToCdnUrls(keys: string[]): string[] {
  const urls: string[] = [];
  for (const key of keys) {
    const url = r2KeyToCdnUrl(key);
    if (!url) continue;
    urls.push(url);
    // HTML uses `?v=` on CSS; CF caches that URL separately from the bare path.
    if (VERSIONED_STATIC_CSS.has(key) && STYLES_CACHE_VERSION) {
      urls.push(`${url}?v=${encodeURIComponent(STYLES_CACHE_VERSION)}`);
    }
  }
  return urls;
}

export function cdnPurgeEnabled(argv: string[]): boolean {
  if (argv.includes("--no-purge")) return false;
  const raw = process.env.CDN_PURGE?.trim().toLowerCase();
  if (raw === "false" || raw === "0" || raw === "no") return false;
  return true;
}

type CfEnvelope = {
  success?: boolean;
  errors?: { message?: string }[];
};

export async function purgeCdnUrls(urls: string[]): Promise<number> {
  const unique = [...new Set(urls)];
  if (unique.length === 0) return 0;

  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const zoneId = process.env.CLOUDFLARE_ZONE_ID?.trim();
  if (!token || !zoneId) {
    console.error(
      "[cf-purge] missing CLOUDFLARE_API_TOKEN or CLOUDFLARE_ZONE_ID (required after R2 uploads)",
    );
    process.exit(1);
  }

  const batchSize = Number(process.env.CDN_PURGE_BATCH_SIZE ?? 30);
  if (!Number.isSafeInteger(batchSize) || batchSize < 1) {
    throw new Error("CDN_PURGE_BATCH_SIZE must be a positive integer");
  }
  let purged = 0;

  for (let i = 0; i < unique.length; i += batchSize) {
    const batch = unique.slice(i, i + batchSize);
    const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${zoneId}/purge_cache`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ files: batch }),
    });

    let body: CfEnvelope = {};
    try {
      body = (await res.json()) as CfEnvelope;
    } catch {
      // ignore parse errors; handle below
    }

    if (!res.ok || !body.success) {
      const msg =
        body.errors
          ?.map((e) => e.message)
          .filter(Boolean)
          .join("; ") || `${res.status} ${res.statusText}`;
      console.error(`[cf-purge] batch failed (${batch.length} urls): ${msg}`);
      process.exit(1);
    }

    purged += batch.length;
    console.log(`[cf-purge] purged ${purged}/${unique.length}`);
  }

  return purged;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const keys = args.filter((arg) => arg !== "--dry-run");
  if (!keys.length || keys.some((key) => !r2KeyToCdnUrl(key))) {
    throw new Error("Expected one or more R2 keys starting with static/, img/ or vendor/");
  }
  const urls = r2KeysToCdnUrls(keys);
  if (args.includes("--dry-run")) console.log(urls.join("\n"));
  else await purgeCdnUrls(urls);
}
