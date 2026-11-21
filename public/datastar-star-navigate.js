/**
 * data-star-navigate="true" on same-origin links: soft navigation via POST
 * /api/star/navigate and live SSE patches on GET /api/sse/live.
 */
import { attribute, actions, getPath } from "/datastar.js";

const NAV_PATCH_WAIT_MS = 350;
const LIVE_SSE_KEY = "star-live-sse-on-order";

function isEnabled(value) {
  return value === true || value === "true";
}

function shouldIgnoreClick(event) {
  if (event.defaultPrevented) return true;
  if (event.button !== 0) return true;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return true;
  return false;
}

function resolveNavigateUrl(anchor) {
  const href = anchor.getAttribute("href");
  if (!href) return null;
  if (anchor.target === "_blank" || anchor.hasAttribute("download")) return null;
  const url = new URL(href, location.href);
  if (url.origin !== location.origin) return null;
  if (url.hash && url.pathname === location.pathname && url.search === location.search) {
    return null;
  }
  return url;
}

function actionCtx(el) {
  return {
    el,
    evt: null,
    error: (code, detail) => {
      console.error("[star-navigate]", code, detail);
      return new Error(String(code));
    },
  };
}

function waitForNavMorph() {
  const shell = document.getElementById("page-shell");
  if (!shell) {
    return new Promise((resolve) => setTimeout(resolve, NAV_PATCH_WAIT_MS));
  }
  return new Promise((resolve) => {
    const deadline = setTimeout(() => {
      observer.disconnect();
      resolve();
    }, NAV_PATCH_WAIT_MS);
    const observer = new MutationObserver(() => {
      clearTimeout(deadline);
      observer.disconnect();
      resolve();
    });
    observer.observe(shell, { childList: true, subtree: true });
  });
}

/** Reconnect live SSE only when entering or leaving /order (order-cart channel). */
function reconnectLiveSseIfNeeded(pathname) {
  const onOrder = pathname === "/order";
  const wasOnOrder = sessionStorage.getItem(LIVE_SSE_KEY) === "1";
  if (onOrder === wasOnOrder) return;

  sessionStorage.setItem(LIVE_SSE_KEY, onOrder ? "1" : "0");

  const livePath = onOrder ? "/api/sse/live?channel=order-cart" : "/api/sse/live";
  if (typeof window.sseAbortAll === "function") {
    window.sseAbortAll();
  }
  void actions
    .get(actionCtx(document.body), livePath, {
      requestCancellation: window.sseController(),
      openWhenHidden: true,
    })
    .catch(() => {});
}

function applySignalMeta(patch) {
  const next = patch?.pageTitle;
  if (typeof next === "string" && next) {
    document.title = next;
  }
  const channel = patch?.liveSseChannel;
  if (channel === "order-cart" || channel === "") {
    const onOrder = channel === "order-cart";
    const wasOnOrder = sessionStorage.getItem(LIVE_SSE_KEY) === "1";
    if (onOrder !== wasOnOrder) {
      reconnectLiveSseIfNeeded(onOrder ? "/order" : "/");
    }
  }
}

document.addEventListener("datastar-signal-patch", () => {
  const starPath = getPath("starPath");
  const pageTitle = getPath("pageTitle");
  const liveSseChannel = getPath("liveSseChannel");
  if (starPath == null && pageTitle == null && liveSseChannel == null) return;
  applySignalMeta({
    pageTitle: typeof pageTitle === "string" ? pageTitle : undefined,
    liveSseChannel: liveSseChannel != null ? String(liveSseChannel) : undefined,
  });
});

async function postNavigate(el, path) {
  const q = encodeURIComponent(path);
  await actions.post(actionCtx(el), `/api/star/navigate?path=${q}`, {
    retry: "never",
  });
}

async function navigateTo(el, url, { updateHistory = true } = {}) {
  const path = url.pathname + url.search;
  const displayUrl = path + url.hash;
  try {
    await postNavigate(el, path);
    await waitForNavMorph();
    if (updateHistory) {
      history.pushState({ star: true }, "", displayUrl);
    }
    reconnectLiveSseIfNeeded(url.pathname);
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    const heading = document.getElementById("main-heading");
    if (heading) {
      heading.focus({ preventScroll: true });
    }
    return true;
  } catch (err) {
    console.warn("[star-navigate] falling back to full navigation", err);
    location.assign(displayUrl);
    return false;
  }
}

let popstateNavigation = false;

window.addEventListener("popstate", () => {
  if (popstateNavigation) return;
  const path = location.pathname + location.search;
  const url = new URL(path, location.origin);
  popstateNavigation = true;
  void navigateTo(document.body, url, { updateHistory: false }).finally(() => {
    popstateNavigation = false;
  });
});

// Seed order-channel flag on first load (body data-init already opened the right stream).
sessionStorage.setItem(LIVE_SSE_KEY, location.pathname === "/order" ? "1" : "0");

attribute({
  name: "star-navigate",
  apply({ el, value }) {
    if (!(el instanceof HTMLAnchorElement)) return;
    if (!isEnabled(value)) return;

    const onClick = (event) => {
      if (shouldIgnoreClick(event)) return;
      const url = resolveNavigateUrl(el);
      if (!url) return;
      event.preventDefault();
      void navigateTo(el, url);
    };

    el.addEventListener("click", onClick, true);
    return () => el.removeEventListener("click", onClick, true);
  },
});