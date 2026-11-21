import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { isValidImageKey } from "./image-transform";
import { ensureDataDirs, ORIGINALS_DIR } from "./paths";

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

  const bundle = originalsBundlePath();
  if (!existsSync(bundle)) {
    if (mode === "on") {
      log(`bundle missing: ${bundle}`);
    }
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
  const proc = Bun.spawn(["unzip", "-o", "-q", bundle, "-d", ORIGINALS_DIR], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const code = await proc.exited;
  if (code !== 0) {
    const err = await new Response(proc.stderr).text();
    throw new Error(`unzip failed (${code}): ${err.trim() || "unknown error"}`);
  }

  writeFileSync(markerPath(), `${sha}\n`, "utf8");
  const count = localOriginalCount();
  log(
    `extract done — ${count.toLocaleString()} originals in ${((Date.now() - started) / 1000).toFixed(1)}s`,
  );
  return "extracted";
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

  log(`packing ${count.toLocaleString()} files → ${bundle}`);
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

  const sha = bundleSha256(bundle);
  log(`pack done — sha256 ${sha} (${Bun.file(bundle).size.toLocaleString()} bytes)`);
}
