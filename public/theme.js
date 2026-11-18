(() => {
  const KEY = "starmaster_theme";
  /** @type {"light" | "dark" | null} */
  let memoryOverride = null;

  function systemTheme() {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  function readOverride() {
    try {
      const stored = localStorage.getItem(KEY);
      if (stored === "light" || stored === "dark") return stored;
      return null;
    } catch {
      return memoryOverride;
    }
  }

  function writeOverride(value) {
    try {
      if (value === null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, value);
      memoryOverride = null;
    } catch {
      memoryOverride = value;
    }
  }

  function renderedTheme() {
    return readOverride() ?? systemTheme();
  }

  function applyTheme() {
    const meta = document.querySelector('meta[name="color-scheme"]');
    const override = readOverride();
    if (meta) {
      meta.setAttribute("content", override ?? "light dark");
    }

    const toggle = document.getElementById("theme-toggle");
    if (!toggle) return;

    const next = renderedTheme() === "dark" ? "light" : "dark";
    toggle.setAttribute("aria-pressed", override ? "true" : "false");
    toggle.setAttribute("aria-label", `Switch to ${next} mode`);
    toggle.textContent = next === "dark" ? "Dark mode" : "Light mode";
  }

  applyTheme();

  document.getElementById("theme-toggle")?.addEventListener("click", () => {
    const target = renderedTheme() === "dark" ? "light" : "dark";
    writeOverride(target === systemTheme() ? null : target);
    applyTheme();
  });

  window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", () => {
      applyTheme();
    });

  window.addEventListener("storage", (event) => {
    if (event.key === KEY) applyTheme();
  });

  const searchInput = document.getElementById("site-search");
  const searchResults = document.getElementById("search-dropdown-results");
  if (searchInput && searchResults) {
    const syncExpanded = () => {
      const open = searchResults.childElementCount > 0;
      searchInput.setAttribute("aria-expanded", open ? "true" : "false");
      if (!open) searchInput.removeAttribute("aria-activedescendant");
    };
    syncExpanded();
    new MutationObserver(syncExpanded).observe(searchResults, {
      childList: true,
    });
  }
})();
