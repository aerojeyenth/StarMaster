/**
 * Pre-generate WebP variants for every local original under ORIGINALS_DIR.
 */

import { warmImageCacheFromDisk } from "../src/lib/image-transform";

function log(msg: string) {
  console.log(`[warm-image-cache] ${msg}`);
}

const result = await warmImageCacheFromDisk(log);
if (result.keys === 0) {
  log("no local originals found — run seed with SEED_MIRROR_IMAGES=true first");
  process.exit(1);
}
