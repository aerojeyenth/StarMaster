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
import { isValidImageKey } from "./image-transform";
import { ensureDataDirs, ORIGINALS_DIR } from "./paths";
import { extractZipToDir } from "./zip-fs";

const MARKER = ".originals-bundle.sha256";

function dataRoot(): string {
  return process.env.DATA_DIR ?? join(process.cwd(), "data");
}

export function originalsBundlePath(): string {
  return process.env.ORIGINALS_BUNDLE_PATH ?? join(dataRoot(), "originals.zip");
}

function markerPath(): string {
  return join(ORIGINALS_DIR, MARKER);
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

function localOriginalCount(): number {
  try {
    return readdirSync(ORIGINALS_DIR).filter((n) => isValidImageKey(n)).length;
  } catch {
    return 0;
  }
}

function extractMode(): "off" | "on" | "auto" {
  const raw = (process.env.EXTRACT_ORIGINALS ?? "auto").toLowerCase();
  if (raw === "false" || raw === "0" || raw === "off") return "off";
  if (raw === "true" || raw === "1" || raw === "on") return "on";
  return "auto";
}

export type ExtractOriginalsResult = "skipped" | "extracted" | "no_bundle";

async function ensureBundleDownloaded(bundle: string, log: (msg: string) => void): Promise<boolean> {
  if (existsSync(bundle)) return true;
  const url = process.env.ORIGINALS_BUNDLE_URL?.trim();
  if (!url) return false;

  log(`downloading originals bundle → ${bundle}`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`ORIGINALS_BUNDLE_URL failed: HTTP ${res.status}`);
  }
  mkdirSync(dirname(bundle), { recursive: true });
  await Bun.write(bundle, res);
  log(`bundle download complete (${Bun.file(bundle).size.toLocaleString()} bytes)`);
  return true;
}

/**
 * Unzip ORIGINALS_BUNDLE_PATH into ORIGINALS_DIR when needed.
 * Idempotent: skips when marker sha256 matches the bundle file.
 */
export async function ensureOriginalsBundleExtracted(
  log: (msg: string) => void = () => {},
): Promise<ExtractOriginalsResult> {
  const mode = extractMode();
  if (mode === "off") {
    log("EXTRACT_ORIGINALS=false — skip bundle extract");
    return "skipped";
  }

  ensureDataDirs();
  const onDisk = localOriginalCount();
  if (mode === "auto" && onDisk > 0 && process.env.FORCE_EXTRACT_ORIGINALS !== "1") {
    log(
      `${onDisk.toLocaleString()} originals already on disk under ${ORIGINALS_DIR}; skip bundle (loose files / git LFS)`,
    );
    return "skipped";
  }

  const bundle = originalsBundlePath();
  const haveBundle = await ensureBundleDownloaded(bundle, log);
  if (!haveBundle) {
    log(
      `originals bundle missing: ${bundle} (use data/originals/ via git LFS, data/originals.zip, or ORIGINALS_BUNDLE_URL)`,
    );
    return "no_bundle";
  }

  ensureDataDirs();
  const sha = bundleSha256(bundle);
  const force = process.env.FORCE_EXTRACT_ORIGINALS === "1";
  const marker = readMarker();
  const haveFiles = localOriginalCount() > 0;

  if (!force && marker === sha && haveFiles) {
    log(`originals bundle unchanged (${sha.slice(0, 12)}…); skip extract`);
    return "skipped";
  }

  if (mode === "auto" && !force && marker === sha && !haveFiles) {
    log("marker matches but originals missing; re-extracting");
  }

  log(`extracting ${bundle} → ${ORIGINALS_DIR}`);
  const started = Date.now();
  await extractZipToDir(bundle, ORIGINALS_DIR, {
    onProgress: (p) => {
      if (p.files > 0 && p.files % 2500 === 0) {
        log(`extract progress: ${p.files.toLocaleString()} files`);
      }
    },
  });

  writeFileSync(markerPath(), `${sha}\n`, "utf8");
  const count = localOriginalCount();
  log(
    `extract done — ${count.toLocaleString()} originals in ${((Date.now() - started) / 1000).toFixed(1)}s`,
  );
  return "extracted";
}

async function packWithYazl(bundle: string, names: string[], log: (msg: string) => void): Promise<void> {
  const zipfile = new yazl.ZipFile();
  for (const name of names) {
    zipfile.addFile(join(ORIGINALS_DIR, name), name);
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
    cwd: ORIGINALS_DIR,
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

/** Build data/originals.zip from files under ORIGINALS_DIR (maintainer tooling). */
export async function packOriginalsBundle(log: (msg: string) => void = () => {}): Promise<void> {
  const count = localOriginalCount();
  if (count === 0) {
    throw new Error(`no originals under ${ORIGINALS_DIR} — run seed mirror first`);
  }

  const bundle = originalsBundlePath();
  mkdirSync(dirname(bundle), { recursive: true });
  if (existsSync(bundle)) {
    unlinkSync(bundle);
  }

  const names = readdirSync(ORIGINALS_DIR).filter(
    (n) => n !== MARKER && isValidImageKey(n),
  );
  log(`packing ${names.length.toLocaleString()} files → ${bundle}`);

  const usedCli = await packWithZipCli(bundle, log);
  if (!usedCli) {
    log("zip CLI not found — packing with yazl");
    await packWithYazl(bundle, names, log);
  }

  const sha = bundleSha256(bundle);
  log(`pack done — sha256 ${sha} (${Bun.file(bundle).size.toLocaleString()} bytes)`);
}
