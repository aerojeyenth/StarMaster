import { packOriginalsBundle } from "../src/lib/originals-bundle";

function log(msg: string) {
  console.log(`[pack-originals] ${msg}`);
}

await packOriginalsBundle(log);
