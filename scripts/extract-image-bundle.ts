import { ensureOriginalsBundleExtracted } from "../src/lib/originals-bundle";

function log(msg: string) {
  console.log(`[extract-originals] ${msg}`);
}

const result = await ensureOriginalsBundleExtracted(log);
const mode = (process.env.EXTRACT_ORIGINALS ?? "auto").toLowerCase();
if (result === "no_bundle" && (mode === "true" || mode === "1" || mode === "on")) {
  console.error("[extract-originals] ORIGINALS_BUNDLE_PATH missing but EXTRACT_ORIGINALS=true");
  process.exit(1);
}
