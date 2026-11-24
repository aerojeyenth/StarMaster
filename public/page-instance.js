/**
 * Per-browsing-context pageInstanceId for search SSE routing.
 * Chrome "Duplicate tab" clones Datastar signals and this module's state;
 * remint on pageshow when not bfcache so search stays tab-local.
 */
import { actions, mergePatch } from "datastar";

const PAGE_ID_BYTES = 16;

/** @returns {string} */
function mintPageInstanceId() {
  const bytes = new Uint8Array(PAGE_ID_BYTES);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function livePath() {
  return document.body?.getAttribute("data-live-path")?.trim() ?? "";
}

function subscribeLive(path) {
  // Same URI aborts the previous GET (Datastar requestCancellation: auto).
  void actions.get(
    {
      el: document.body,
      cleanups: new Map(),
      error: (name) => new Error(String(name)),
    },
    path,
  );
}

function rotatePageInstanceAndLive() {
  const path = livePath();
  if (!path) return;

  mergePatch({ pageInstanceId: mintPageInstanceId() });
  subscribeLive(path);
}

/** Set true after the first subscribe in this JS realm (cloned on Duplicate tab). */
let bootstrapped = false;

function bootstrap() {
  if (bootstrapped) return;
  bootstrapped = true;
  rotatePageInstanceAndLive();
}

window.addEventListener("pageshow", (event) => {
  if (event.persisted) return;
  if (!bootstrapped) {
    bootstrap();
    return;
  }
  // Already bootstrapped — remint (covers Chrome Duplicate tab cloning this flag).
  rotatePageInstanceAndLive();
});

document.addEventListener("datastar-ready", bootstrap);

// datastar.js runs before this module; ready may have already fired.
bootstrap();
