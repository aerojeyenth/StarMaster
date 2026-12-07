import { raw } from "hono/html";

export const PERSIST_SCROLL_PENDING_CLASS = "persist-scroll-pending";

/** Legacy key used before `persistScrollStorageKey("categories-nav")`. */
export const CATEGORIES_NAV_SCROLL_LEGACY_KEY = "starmaster:categories-nav-scroll";

export type PersistScrollTarget = {
  elementId: string;
  storageKey: string;
  /** Extra localStorage keys to check for pending/restore (migration). */
  legacyKeys?: string[];
};

export function persistScrollStorageKey(elementId: string): string {
  return `starmaster:scroll:${elementId}`;
}

export function categoriesNavPersistScroll(): PersistScrollTarget {
  return {
    elementId: "categories-nav",
    storageKey: persistScrollStorageKey("categories-nav"),
    legacyKeys: [CATEGORIES_NAV_SCROLL_LEGACY_KEY],
  };
}

/** Emit `data-persist-scroll="…"` for templates. */
export function persistScrollAttr(key: string) {
  const escaped = key.replace(/\\/g, "\\\\").replace(/"/g, "&quot;");
  return raw(`data-persist-scroll="${escaped}"`);
}

function uniqueKeys(targets: PersistScrollTarget[]): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const t of targets) {
    for (const key of [t.storageKey, ...(t.legacyKeys ?? [])]) {
      if (seen.has(key)) continue;
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

/**
 * Sync head boot: if localStorage has a restorable number, inject anti-flash
 * CSS and hide `[data-persist-scroll]` until inline restore runs. Otherwise no-op
 * (no style tag, no class). `Number(null)` is 0, so missing keys must be skipped.
 */
export function persistScrollHeadSnippet(targets: PersistScrollTarget[]) {
  const keysJson = JSON.stringify(uniqueKeys(targets));
  return raw(`(() => {
  try {
    const keys = ${keysJson};
    let found = false;
    for (const key of keys) {
      const y = localStorage.getItem(key);
      if (y != null && Number.isFinite(Number(y))) {
        found = true;
        break;
      }
    }
    if (!found) return;
    const STYLE_ID = "persist-scroll-style";
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent =
        "html.${PERSIST_SCROLL_PENDING_CLASS} [data-persist-scroll]{visibility:hidden}";
      (document.head || document.documentElement).appendChild(style);
    }
    document.documentElement.classList.add("${PERSIST_SCROLL_PENDING_CLASS}");
  } catch (_) {}
})();`);
}

/**
 * Restore scrollTop for one element after the browser's own first layout.
 * Tries storageKey first, then legacyKeys. No stored number → no-op
 * (no layout read/write, no class change).
 *
 * The head snippet and the deferred-stylesheet swap have already invalidated
 * style by the time this runs. Assigning scrollTop in that same turn forces
 * a synchronous layout. A single animation frame still runs before style and
 * layout, so wait two frames: the first lets the browser flush the dirty
 * tree, the second writes scrollTop while layout is clean, then unhides.
 * The timeout covers background tabs, where animation frames never run and
 * the nav would otherwise stay visibility:hidden.
 */
export function persistScrollRestoreSnippet(nonce: string, target: PersistScrollTarget) {
  const keysJson = JSON.stringify([target.storageKey, ...(target.legacyKeys ?? [])]);
  const idJson = JSON.stringify(target.elementId);
  return raw(`<script nonce="${nonce}">(() => {
  const KEYS = ${keysJson};
  const PENDING = "${PERSIST_SCROLL_PENDING_CLASS}";
  const unhide = () => document.documentElement.classList.remove(PENDING);
  try {
    let n = NaN;
    for (const key of KEYS) {
      const y = localStorage.getItem(key);
      if (y == null) continue;
      n = Number(y);
      if (Number.isFinite(n)) break;
      n = NaN;
    }
    if (!Number.isFinite(n)) return;
    const nav = document.getElementById(${idJson});
    if (!nav) {
      unhide();
      return;
    }
    let applied = false;
    const apply = () => {
      if (applied) return;
      applied = true;
      nav.scrollTop = n;
      unhide();
    };
    requestAnimationFrame(() => {
      requestAnimationFrame(apply);
    });
    setTimeout(apply, 1000);
  } catch (_) {
    unhide();
  }
})();</script>`);
}

/**
 * Register `data-persist-scroll` after the Datastar runtime tag.
 * `attribute()` batches plugins and applies this one on the same walk, or a
 * follow-up walk if the runtime already flushed.
 */
export function persistScrollPluginSnippet(nonce: string) {
  return raw(`<script type="module" nonce="${nonce}">
import { attribute } from "datastar";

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
</script>`);
}
