(() => {
  /** Suppress the trailing click so slow navigations don't double-fire. */
  let suppressClickHref = null;

  /**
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

  document.addEventListener(
    "mousedown",
    (event) => {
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
