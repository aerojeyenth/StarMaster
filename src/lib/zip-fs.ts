import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import type { Entry, ZipFile } from "yauzl";
import { open as openZip } from "yauzl";

/** Reject zip-slip paths (`../`, absolute names). Returns a path under `destRoot`. */
export function safeZipEntryPath(destRoot: string, entryName: string): string | null {
  const normalized = entryName.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("../")) {
    return null;
  }
  const out = resolve(destRoot, normalized);
  const root = resolve(destRoot);
  const rootPrefix = root.endsWith(sep) ? root : `${root}${sep}`;
  if (out !== root && !out.startsWith(rootPrefix)) {
    return null;
  }
  return out;
}

function openZipFile(path: string): Promise<ZipFile> {
  return new Promise((resolvePromise, reject) => {
    openZip(path, { lazyEntries: true, autoClose: false }, (err, zipfile) => {
      if (err || !zipfile) {
        reject(err ?? new Error(`failed to open zip: ${path}`));
        return;
      }
      resolvePromise(zipfile);
    });
  });
}

function openEntryReadStream(zipfile: ZipFile, entry: Entry): Promise<NodeJS.ReadableStream> {
  return new Promise((resolvePromise, reject) => {
    zipfile.openReadStream(entry, (err, stream) => {
      if (err || !stream) {
        reject(err ?? new Error(`failed to read zip entry: ${entry.fileName}`));
        return;
      }
      resolvePromise(stream);
    });
  });
}

async function forEachZipEntry(
  zipfile: ZipFile,
  visit: (entry: Entry) => Promise<void>,
): Promise<void> {
  await new Promise<void>((resolvePromise, reject) => {
    const onEntry = (entry: Entry) => {
      visit(entry)
        .then(() => zipfile.readEntry())
        .catch(reject);
    };
    const onEnd = () => resolvePromise();
    const onError = (err: Error) => reject(err);
    zipfile.on("entry", onEntry);
    zipfile.on("end", onEnd);
    zipfile.on("error", onError);
    zipfile.readEntry();
  });
}

export type ExtractZipProgress = {
  entries: number;
  files: number;
  bytes: number;
};

/**
 * Stream a zip archive to disk (no external `unzip` binary required).
 */
export async function extractZipToDir(
  zipPath: string,
  destDir: string,
  opts: { onProgress?: (p: ExtractZipProgress) => void } = {},
): Promise<ExtractZipProgress> {
  if (!existsSync(zipPath)) {
    throw new Error(`zip not found: ${zipPath}`);
  }
  mkdirSync(destDir, { recursive: true });

  const zipfile = await openZipFile(zipPath);
  const progress: ExtractZipProgress = { entries: 0, files: 0, bytes: 0 };

  try {
    await forEachZipEntry(zipfile, async (entry) => {
      progress.entries++;

      const target = safeZipEntryPath(destDir, entry.fileName);
      if (!target) {
        throw new Error(`unsafe zip entry path: ${entry.fileName}`);
      }

      if (entry.fileName.endsWith("/")) {
        mkdirSync(target, { recursive: true });
        return;
      }

      mkdirSync(dirname(target), { recursive: true });
      const readStream = await openEntryReadStream(zipfile, entry);
      await pipeline(readStream, createWriteStream(target));
      progress.files++;
      progress.bytes += entry.uncompressedSize;
      opts.onProgress?.(progress);
    });
  } finally {
    zipfile.close();
  }

  return progress;
}

/** Extract a single member from a zip into `outPath` (used for `data.sql` in seed). */
export async function extractZipMemberToFile(
  zipPath: string,
  memberName: string,
  outPath: string,
): Promise<void> {
  const zipfile = await openZipFile(zipPath);
  const want = memberName.replace(/\\/g, "/");

  await new Promise<void>((resolvePromise, reject) => {
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      zipfile.close();
      if (err) reject(err);
      else resolvePromise();
    };

    const onEntry = (entry: Entry) => {
      const norm = entry.fileName.replace(/\\/g, "/");
      if (norm !== want && norm !== `./${want}`) {
        zipfile.readEntry();
        return;
      }
      mkdirSync(dirname(outPath), { recursive: true });
      openEntryReadStream(zipfile, entry)
        .then((readStream) => pipeline(readStream, createWriteStream(outPath)))
        .then(() => finish())
        .catch((err: Error) => finish(err));
    };
    const onEnd = () => finish(new Error(`zip entry not found: ${memberName}`));
    const onError = (err: Error) => finish(err);

    zipfile.on("entry", onEntry);
    zipfile.on("end", onEnd);
    zipfile.on("error", onError);
    zipfile.readEntry();
  });
}
