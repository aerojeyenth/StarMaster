import { packImageCacheBundle } from "../src/lib/img-cache-bundle";

function log(msg: string) {
  console.log(`[pack-img-cache] ${msg}`);
}

await packImageCacheBundle(log);