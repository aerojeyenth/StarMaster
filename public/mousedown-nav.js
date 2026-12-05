(() => {
  const KEY = "starmaster_nav";
  /** @type {boolean | null} */
  let memoryFastNav = null;
  /** Suppress the trailing click so slow navigations don't double-fire. */
  let suppressClickHref = null;

  function readFastNav() {
    try {
      // Missing key or any value other than "click" => mousedown (turbo) on.
      return localStorage.getItem(KEY) !== "click";
    } catch {
      return memoryFastNav !== false;
    }
  }

  function writeFastNav(enabled) {
    try {
      localStorage.setItem(KEY, enabled ? "mousedown" : "click");
      memoryFastNav = null;
    } catch {
      memoryFastNav = enabled;
    }
  }

  function applyToggle() {
    const enabled = readFastNav();
    const toggle = document.getElementById("nav-timing-toggle");
    if (toggle) {
      toggle.setAttribute("aria-pressed", enabled ? "true" : "false");
      toggle.setAttribute(
        "aria-label",
        enabled ? "Navigate on click" : "Navigate on mousedown",
      );
    }
    const hint = document.getElementById("nav-timing-hint");
    if (hint) {
      hint.textContent = enabled
        ? "TurboMode: Links load on mousedown."
        : "Normal mode: Links wait for a full onclick.";
    }
  }

  /**
   * Same helper as onmousedown-navigation (plus optional turbo gate).
   * @param {MouseEvent} event
   * @returns {URL | null}
   */
  function navigationUrl(event) {
    if (event.defaultPrevented) return null;
    if (event.button !== 0) return null;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;

    const target = event.target;
    if (!(target instanceof Element)) return null;

    const anchor = target.closest("a[href]");
    if (!anchor) return null;
    if (anchor.closest("[data-no-mousedown-nav]")) return null;
    if (anchor.hasAttribute("download")) return null;

    const linkTarget = anchor.getAttribute("target");
    if (linkTarget && linkTarget !== "_self") return null;

    let url;
    try {
      url = new URL(anchor.href);
    } catch {
      return null;
    }

    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.origin !== location.origin) return null;
    if (url.href === location.href) return null;

    return url;
  }

  applyToggle();

  document.getElementById("nav-timing-toggle")?.addEventListener("click", (event) => {
    event.preventDefault();
    writeFastNav(!readFastNav());
    applyToggle();
  });

  window.addEventListener("storage", (event) => {
    if (event.key === KEY) applyToggle();
  });

  document.addEventListener(
    "mousedown",
    (event) => {
      if (!readFastNav()) return;
      const url = navigationUrl(event);
      if (!url) return;
      event.preventDefault();
      suppressClickHref = url.href;
      location.assign(url.href);
    },
    true,
  );

  document.addEventListener(
    "click",
    (event) => {
      if (!suppressClickHref) return;
      const href = suppressClickHref;
      suppressClickHref = null;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (anchor && anchor.href === href) {
        event.preventDefault();
      }
    },
    true,
  );
})();
