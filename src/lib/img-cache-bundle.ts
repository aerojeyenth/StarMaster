import { createHash } from "node:crypto";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import yazl from "yazl";
import { isValidWebpCacheName } from "./image-transform";
import { ensureDataDirs, IMAGE_CACHE_DIR } from "./paths";
import { extractZipToDir } from "./zip-fs";

const MARKER = ".img-cache-bundle.sha256";

function dataRoot(): string {
  return process.env.DATA_DIR ?? join(process.cwd(), "data");
}

export function imageCacheBundlePath(): string {
  return process.env.IMAGE_CACHE_BUNDLE_PATH ?? join(dataRoot(), "img-cache.zip");
}

function markerPath(): string {
  return join(IMAGE_CACHE_DIR, MARKER);
}

function bundleSha256(path: string): string {
  const hash = createHash("sha256");
  hash.update(readFileSync(path));
  return hash.digest("hex");
}

function readMarker(): string | null {
  try {
    const s = readFileSync(markerPath(), "utf8").trim();
    return s.length > 0 ? s : null;
  } catch {
    return null;
  }
}

function localCacheFileCount(): number {
  try {
    return readdirSync(IMAGE_CACHE_DIR).filter((n) => isValidWebpCacheName(n)).length;
  } catch {
    return 0;
  }
}

function extractMode(): "off" | "on" | "auto" {
  const raw = (process.env.EXTRACT_IMAGE_CACHE ?? "auto").toLowerCase();
  if (raw === "false" || raw === "0" || raw === "off") return "off";
  if (raw === "true" || raw === "1" || raw === "on") return "on";
  return "auto";
}

export type ExtractImageCacheResult = "skipped" | "extracted" | "no_bundle";

async function ensureBundleDownloaded(bundle: string, log: (msg: string) => void): Promise<boolean> {
  if (existsSync(bundle)) return true;
  const url = process.env.IMAGE_CACHE_BUNDLE_URL?.trim();
  if (!url) return false;

  log(`downloading img-cache bundle → ${bundle}`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`IMAGE_CACHE_BUNDLE_URL failed: HTTP ${res.status}`);
  }
  mkdirSync(dirname(bundle), { recursive: true });
  await Bun.write(bundle, res);
  log(`bundle download complete (${Bun.file(bundle).size.toLocaleString()} bytes)`);
  return true;
}

/**
 * Unzip IMAGE_CACHE_BUNDLE_PATH into IMAGE_CACHE_DIR when needed.
 * Idempotent: skips when marker sha256 matches the bundle file.
 */
export async function ensureImageCacheBundleExtracted(
  log: (msg: string) => void = () => {},
): Promise<ExtractImageCacheResult> {
  const mode = extractMode();
  if (mode === "off") {
    log("EXTRACT_IMAGE_CACHE=false — skip img-cache bundle extract");
    return "skipped";
  }

  ensureDataDirs();
  const onDisk = localCacheFileCount();
  if (mode === "auto" && onDisk > 0 && process.env.FORCE_EXTRACT_IMAGE_CACHE !== "1") {
    log(
      `${onDisk.toLocaleString()} WebP cache files already on disk under ${IMAGE_CACHE_DIR}; skip bundle (loose files / git LFS)`,
    );
    return "skipped";
  }

  const bundle = imageCacheBundlePath();
  const haveBundle = await ensureBundleDownloaded(bundle, log);
  if (!haveBundle) {
    log(
      `img-cache bundle missing: ${bundle} (use data/img-cache/ via git LFS, img-cache.zip, IMAGE_CACHE_BUNDLE_URL, or warm on demand)`,
    );
    return "no_bundle";
  }

  ensureDataDirs();
  const sha = bundleSha256(bundle);
  const force = process.env.FORCE_EXTRACT_IMAGE_CACHE === "1";
  const marker = readMarker();
  const haveFiles = localCacheFileCount() > 0;

  if (!force && marker === sha && haveFiles) {
    log(`img-cache bundle unchanged (${sha.slice(0, 12)}…); skip extract`);
    return "skipped";
  }

  if (mode === "auto" && !force && marker === sha && !haveFiles) {
    log("marker matches but img-cache empty; re-extracting");
  }

  log(`extracting ${bundle} → ${IMAGE_CACHE_DIR}`);
  const started = Date.now();
  await extractZipToDir(bundle, IMAGE_CACHE_DIR, {
    onProgress: (p) => {
      if (p.files > 0 && p.files % 10_000 === 0) {
        log(`extract progress: ${p.files.toLocaleString()} files`);
      }
    },
  });

  writeFileSync(markerPath(), `${sha}\n`, "utf8");
  const count = localCacheFileCount();
  log(
    `extract done — ${count.toLocaleString()} WebP variants in ${((Date.now() - started) / 1000).toFixed(1)}s`,
  );
  return "extracted";
}

async function packWithYazl(bundle: string, names: string[], log: (msg: string) => void): Promise<void> {
  const zipfile = new yazl.ZipFile();
  for (const name of names) {
    zipfile.addFile(join(IMAGE_CACHE_DIR, name), name);
  }
  await new Promise<void>((resolve, reject) => {
    const out = createWriteStream(bundle);
    zipfile.outputStream.pipe(out);
    out.on("error", reject);
    zipfile.outputStream.on("error", reject);
    out.on("close", () => resolve());
    zipfile.end();
  });
  log(`packed ${names.length.toLocaleString()} entries with yazl`);
}

async function packWithZipCli(bundle: string, log: (msg: string) => void): Promise<boolean> {
  const which = Bun.spawn(["sh", "-c", "command -v zip"], { stdout: "pipe", stderr: "ignore" });
  if ((await which.exited) !== 0) {
    return false;
  }

  log(`packing with zip CLI → ${bundle}`);
  const proc = Bun.spawn(["zip", "-r", "-q", bundle, ".", "-x", MARKER], {
    cwd: IMAGE_CACHE_DIR,
    stdout: "pipe",
    stderr: "pipe",
  });
  const code = await proc.exited;
  if (code !== 0) {
    const err = await new Response(proc.stderr).text();
    throw new Error(`zip failed (${code}): ${err.trim() || "unknown error"}`);
  }
  return true;
}

/** Build data/img-cache.zip from WebP variants under IMAGE_CACHE_DIR. */
export async function packImageCacheBundle(log: (msg: string) => void = () => {}): Promise<void> {
  const count = localCacheFileCount();
  if (count === 0) {
    throw new Error(`no WebP cache under ${IMAGE_CACHE_DIR} — run bun run warm:images first`);
  }

  const bundle = imageCacheBundlePath();
  mkdirSync(dirname(bundle), { recursive: true });
  if (existsSync(bundle)) {
    unlinkSync(bundle);
  }

  const names = readdirSync(IMAGE_CACHE_DIR).filter((n) => n !== MARKER && isValidWebpCacheName(n));
  log(`packing ${names.length.toLocaleString()} files → ${bundle}`);

  const usedCli = await packWithZipCli(bundle, log);
  if (!usedCli) {
    log("zip CLI not found — packing with yazl");
    await packWithYazl(bundle, names, log);
  }

  const sha = bundleSha256(bundle);
  log(`pack done — sha256 ${sha} (${Bun.file(bundle).size.toLocaleString()} bytes)`);
}