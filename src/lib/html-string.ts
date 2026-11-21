/** Flatten hono/html nodes into a single HTML string (for SSE patches). */
export function htmlToString(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(htmlToString).join("");
  if (node == null || typeof node === "boolean") return "";
  return String(node);
}
