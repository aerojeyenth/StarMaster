import { warmCatalogCache } from "@/db/catalog-cache";
import { startWalCheckpointWorker } from "@/db/checkpoint";
import { warmSearchCache } from "@/db/queries";
import { startLifetimePageViewsFlush } from "@/lib/analytics";
import { startGuestCleanup } from "@/lib/auth";
import { imageCacheMissingCount, warmImageCacheFromDisk } from "@/lib/image-transform";
import { warmMinifiedStyles } from "@/lib/minified-styles";
import { ensureDataDirs } from "@/lib/paths";
import "@/db/client";

async function warmImageCacheIfNeeded(): Promise<void> {
  if (process.env.WARM_IMAGE_CACHE_ON_BOOT === "false") {
    return;
  }

  const { keys, missing } = imageCacheMissingCount();
  if (keys === 0) {
    console.log("[boot] image warm skipped (no originals on disk)");
    return;
  }
  if (missing === 0 && process.env.FORCE_IMAGE_WARM !== "1") {
    console.log("[boot] image cache already complete");
    return;
  }

  console.log(`[boot] warming image cache (${missing} variants missing for ${keys} originals)`);
  const result = await warmImageCacheFromDisk((msg) => console.log(`[boot] ${msg}`));
  if (result.failed > 0) {
    console.warn(`[boot] image warm finished with ${result.failed} failed variants`);
  }
}

export async function bootApplication(): Promise<void> {
  ensureDataDirs();
  startGuestCleanup();
  startLifetimePageViewsFlush();
  warmCatalogCache();
  warmSearchCache();
  await warmMinifiedStyles();
  await warmImageCacheIfNeeded();
  startWalCheckpointWorker();
}
