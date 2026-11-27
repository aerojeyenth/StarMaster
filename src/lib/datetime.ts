/** SQLite `datetime('now')` on orders — UTC wall time without a zone suffix. */
export function sqliteCreatedAtToIso(createdAt: string): string {
  if (!createdAt) return createdAt;
  if (createdAt.includes("T")) {
    if (createdAt.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(createdAt)) {
      return createdAt;
    }
    return `${createdAt}Z`;
  }
  return `${createdAt.trim().replace(" ", "T")}Z`;
}

export const ORDER_HISTORY_DATETIME_INTL_OPTIONS = {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
} as const;

/** JS object literal using single quotes (safe inside HTML `data-text="…"` attributes). */
function intlOptionsLiteral(options: Record<string, string>): string {
  const parts = Object.entries(options).map(([key, value]) => `${key}: '${value}'`);
  return `{ ${parts.join(", ")} }`;
}

/** Datastar expression for client-local `@intl('datetime', …)` (requires `datastarIntl` on layout). */
export function datastarIntlDatetimeExpr(
  isoUtc: string,
  options: Record<string, string> = ORDER_HISTORY_DATETIME_INTL_OPTIONS,
): string {
  const safeIso = isoUtc.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `@intl('datetime', new Date('${safeIso}'), ${intlOptionsLiteral(options)})`;
}
