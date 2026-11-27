export function htmlString(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(htmlString).join("");
  if (node == null || typeof node === "boolean") return "";
  return String(node);
}
