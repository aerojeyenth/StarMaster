import { randomBytes } from "node:crypto";

const TAB_ID_RE = /^[a-f0-9]{32}$/;

export function isValidTabId(value: string | null | undefined): value is string {
  return typeof value === "string" && TAB_ID_RE.test(value);
}

export function isValidPageInstanceId(value: string | null | undefined): value is string {
  return isValidTabId(value);
}

export function mintPageInstanceId(): string {
  return randomBytes(16).toString("hex");
}