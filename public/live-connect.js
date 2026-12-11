/**
 * Watchdog for long-lived GET /live: retries if no successful stream open (mobile load races).
 * Success is signaled via `star-live-opened` on `document` (consumed by Datastar on `<body>`).
 */
(() => {
  const MAX_ATTEMPTS = 6;
  const INTERVAL_MS = 2500;

  let attempts = 0;

  const isLiveFetch = (detail) => {
    if (!detail || typeof detail !== "object") return false;
    const url = detail.url ?? detail.request?.url ?? detail.b ?? "";
    return String(url).includes("/live");
  };

  document.addEventListener("datastar-fetch", (event) => {
    if (!isLiveFetch(event.detail)) return;
    window.__starLiveOpen = true;
    document.body?.dispatchEvent(new CustomEvent("star-live-opened", { bubbles: false }));
  });

  const requestConnect = () => {
    document.body?.dispatchEvent(new CustomEvent("star-live-connect", { bubbles: false }));
  };

  const startWatchdog = () => {
    const id = window.setInterval(() => {
      if (window.__starLiveOpen) {
        window.clearInterval(id);
        return;
      }
      attempts += 1;
      requestConnect();
      if (attempts >= MAX_ATTEMPTS) {
        window.clearInterval(id);
      }
    }, INTERVAL_MS);
  };

  if (document.readyState === "complete") {
    startWatchdog();
  } else {
    window.addEventListener("load", startWatchdog, { once: true });
  }

  if (window.matchMedia("(pointer: coarse)").matches) {
    window.addEventListener("pageshow", (event) => {
      if (event.persisted && !window.__starLiveOpen) {
        requestConnect();
      }
    });
  }
})();