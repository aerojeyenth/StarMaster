import { raw } from "hono/html";

/** Runs before Datastar so each browser tab gets its own `paneId` (sessionStorage). */
export function paneIdBootstrapSnippet(nonce: string) {
  return raw(`<script nonce="${nonce}">
(function () {
  const KEY = "starmaster_pane_id";
  const RE = /^[a-f0-9]{32}$/;
  let paneId = "";
  try {
    paneId = sessionStorage.getItem(KEY) || "";
  } catch (_) {}
  if (!RE.test(paneId)) {
    paneId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    try {
      sessionStorage.setItem(KEY, paneId);
    } catch (_) {}
  }
  document.body.setAttribute("data-signals:pane-id", "'" + paneId + "'");
  const paneField = document.getElementById("search-pane-id");
  if (paneField instanceof HTMLInputElement) paneField.value = paneId;
})();
</script>`);
}