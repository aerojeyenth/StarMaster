(() => {
  if (HTMLScriptElement.supports?.("speculationrules")) {
    return;
  }

  const EXCLUDED = ["/order", "/order-history", "/architecture"];

  function excludedPath(pathname) {
    return EXCLUDED.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  }

  const prefetched = new Set();
  let hoverTimer;

  function prefetchDocument(href) {
    if (prefetched.has(href)) return;
    prefetched.add(href);
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.href = href;
    document.head.append(link);
  }

  function maybePrefetch(anchor) {
    const href = anchor.getAttribute("href");
    if (!href?.startsWith("/")) return;
    if (anchor.hasAttribute("download")) return;
    const rel = anchor.getAttribute("rel") ?? "";
    if (/\bnofollow\b/.test(rel)) return;
    try {
      const path = new URL(href, location.origin).pathname;
      if (excludedPath(path)) return;
    } catch {
      return;
    }
    prefetchDocument(href);
  }

  function onPointerDown(event) {
    const anchor = event.target.closest?.("a[href^='/']");
    if (!anchor) return;
    if (hoverTimer) {
      clearTimeout(hoverTimer);
      hoverTimer = undefined;
    }
    maybePrefetch(anchor);
  }

  function onHover(event) {
    const anchor = event.target.closest?.("a[href^='/']");
    if (!anchor) return;
    if (hoverTimer) clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      hoverTimer = undefined;
      maybePrefetch(anchor);
    }, 200);
  }

  const main = document.getElementById("main-content");
  if (!main) return;
  main.addEventListener("mouseover", onHover, { passive: true });
  main.addEventListener("pointerdown", onPointerDown, { passive: true });
})();
