/**
 * Datastar attribute plugin: data-persist-scroll="storageKey"
 * Saves el.scrollTop to localStorage on scroll (throttled) and click.
 * Anti-flash CSS + restore run via server sync scripts (see src/lib/persist-scroll.ts).
 */
import { attribute } from "./datastar.js";

const THROTTLE_MS = 100;

attribute({
  name: "persist-scroll",
  requirement: {
    key: "denied",
    value: "must",
  },
  apply({ el, value }) {
    const key = typeof value === "string" ? value.trim() : "";
    if (!key) return;

    const persist = () => {
      try {
        localStorage.setItem(key, String(el.scrollTop));
      } catch (_) {}
    };

    let timeout;
    const onScroll = () => {
      clearTimeout(timeout);
      timeout = setTimeout(persist, THROTTLE_MS);
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("click", persist, true);

    return () => {
      clearTimeout(timeout);
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("click", persist, true);
    };
  },
});
