import { ensureImageCacheBundleExtracted } from "../src/lib/img-cache-bundle";
import { ensureOriginalsBundleExtracted } from "../src/lib/originals-bundle";

function originalsLog(msg: string) {
  console.log(`[extract-originals] ${msg}`);
}

function cacheLog(msg: string) {
  console.log(`[extract-img-cache] ${msg}`);
}

const originals = await ensureOriginalsBundleExtracted(originalsLog);
const originalsMode = (process.env.EXTRACT_ORIGINALS ?? "auto").toLowerCase();
if (originals === "no_bundle") {
  console.error(
    "[extract-originals] no bundle on disk — pages will show placeholders until data/originals.zip is in the image or ORIGINALS_BUNDLE_URL is set",
  );
  if (originalsMode === "true" || originalsMode === "1" || originalsMode === "on") {
    process.exit(1);
  }
}

const cache = await ensureImageCacheBundleExtracted(cacheLog);
const cacheMode = (process.env.EXTRACT_IMAGE_CACHE ?? "auto").toLowerCase();
if (cache === "no_bundle") {
  console.error(
    "[extract-img-cache] no bundle — resized WebP will be generated on first /img request, or set IMAGE_CACHE_BUNDLE_URL / run bun run warm:images",
  );
  if (cacheMode === "true" || cacheMode === "1" || cacheMode === "on") {
    process.exit(1);
  }
}