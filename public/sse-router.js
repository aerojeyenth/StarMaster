/**
 * Soft navigation: GET /api/navigate returns 204 and the server pushes a full
 * document morph on the open cart SSE `route` channel.
 */
(() => {
  if (window.__starmasterSseRouter) return;
  window.__starmasterSseRouter = true;

  const navigateUrl = (path, replaceHistory) => {
    const params = new URLSearchParams({ path });
    if (replaceHistory) params.set("replaceHistory", "1");
    const datastar = readTabIdPayload();
    if (datastar) params.set("datastar", datastar);
    return `/api/navigate?${params}`;
  };

  const readTabIdPayload = () => {
    try {
      const stored = localStorage.getItem("datastar-signals");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed.tabId === "string") {
          return JSON.stringify({ tabId: parsed.tabId });
        }
      }
    } catch (_) {}
    const match = document.cookie.match(/(?:^|;\s*)tab_id=([^;]+)/);
    if (match) {
      return JSON.stringify({ tabId: decodeURIComponent(match[1]) });
    }
    return "";
  };

  const shouldMorphLink = (anchor, event) => {
    if (!(anchor instanceof HTMLAnchorElement)) return false;
    if (event.defaultPrevented) return false;
    if (event.button !== 0) return false;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
    if (anchor.target && anchor.target !== "_self") return false;
    if (anchor.hasAttribute("download")) return false;
    if (anchor.getAttribute("rel")?.includes("external")) return false;
    return true;
  };

  const sameDocumentPath = (href) => {
    try {
      const url = new URL(href, location.href);
      if (url.origin !== location.origin) return null;
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      const path = url.pathname + url.search;
      if (path.startsWith("/api/")) return null;
      return path;
    } catch {
      return null;
    }
  };

  const navigateFetch = async (path, { replaceHistory = false } = {}) => {
    const headers = { "Datastar-Request": "true" };
    const res = await fetch(navigateUrl(path, replaceHistory), {
      method: "GET",
      headers,
      credentials: "same-origin",
    });
    if (res.status === 404) throw new Error("not found");
    if (res.status !== 204) throw new Error(`navigate ${res.status}`);
    return res;
  };

  const go = async (path, opts) => {
    try {
      await navigateFetch(path, opts);
      const title = document.title;
      if (opts?.replaceHistory) {
        history.replaceState({ ssePath: path }, title, path);
      } else {
        history.pushState({ ssePath: path }, title, path);
      }
    } catch {
      location.assign(path);
    }
  };

  let popstateLock = false;

  addEventListener(
    "click",
    (event) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!anchor || !shouldMorphLink(anchor, event)) return;

      const path = sameDocumentPath(anchor.href);
      if (!path) return;
      if (path === location.pathname + location.search) return;

      event.preventDefault();
      void go(path);
    },
    true,
  );

  addEventListener("popstate", () => {
    if (popstateLock) return;
    const path = location.pathname + location.search;
    popstateLock = true;
    navigateFetch(path, { replaceHistory: true })
      .catch(() => {
        location.reload();
      })
      .finally(() => {
        popstateLock = false;
      });
  });
})();
