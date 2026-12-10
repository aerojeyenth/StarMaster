import { warmCatalogCache } from "@/db/catalog-cache";
import { startWalCheckpointWorker } from "@/db/checkpoint";
import { warmSearchCache } from "@/db/queries";
import { startLifetimePageViewsFlush } from "@/lib/analytics";
import { startGuestCleanup } from "@/lib/auth";
import { warmMinifiedStyles } from "@/lib/minified-styles";
import { ensureDataDirs } from "@/lib/paths";
import "@/db/client";

export async function bootApplication(): Promise<void> {
  ensureDataDirs();
  startGuestCleanup();
  startLifetimePageViewsFlush();
  warmCatalogCache();
  warmSearchCache();
  await warmMinifiedStyles();
  startWalCheckpointWorker();
}
