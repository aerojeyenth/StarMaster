import { createHash } from "node:crypto";

/** Stable local filename for a remote catalog image URL (matches seed mirror). */
export function imageKeyFromUrl(url: string): string {
  return `${createHash("sha256").update(url).digest("hex").slice(0, 16)}.jpg`;
}
