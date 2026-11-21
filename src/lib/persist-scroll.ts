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
 * Sync head boot: inject anti-flash CSS and hide `[data-persist-scroll]`
 * until inline restore runs. No stylesheet changes required per consumer.
 */
export function persistScrollHeadSnippet(targets: PersistScrollTarget[]) {
  const keysJson = JSON.stringify(uniqueKeys(targets));
  return raw(`(() => {
  try {
    const STYLE_ID = "persist-scroll-style";
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent =
        "html.${PERSIST_SCROLL_PENDING_CLASS} [data-persist-scroll]{visibility:hidden}";
      (document.head || document.documentElement).appendChild(style);
    }
    const keys = ${keysJson};
    for (const key of keys) {
      if (localStorage.getItem(key) != null) {
        document.documentElement.classList.add("${PERSIST_SCROLL_PENDING_CLASS}");
        break;
      }
    }
  } catch (_) {}
})();`);
}

/**
 * Restore scrollTop during HTML parse for one element.
 * Tries storageKey first, then legacyKeys. Always removes the pending class.
 */
export function persistScrollRestoreSnippet(nonce: string, target: PersistScrollTarget) {
  const keysJson = JSON.stringify([target.storageKey, ...(target.legacyKeys ?? [])]);
  const idJson = JSON.stringify(target.elementId);
  return raw(`<script nonce="${nonce}">(() => {
  const KEYS = ${keysJson};
  const PENDING = "${PERSIST_SCROLL_PENDING_CLASS}";
  try {
    const nav = document.getElementById(${idJson});
    if (nav) {
      for (const key of KEYS) {
        const y = localStorage.getItem(key);
        const n = y == null ? NaN : Number(y);
        if (Number.isFinite(n)) {
          nav.scrollTop = n;
          break;
        }
      }
    }
  } catch (_) {}
  document.documentElement.classList.remove(PENDING);
})();</script>`);
}
