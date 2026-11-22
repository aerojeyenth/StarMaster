import { html, raw } from "hono/html";
import type { Collection } from "../../db/queries";
import { categoriesNavPersistScroll, persistScrollAttr } from "../../lib/persist-scroll";

export type SidebarActiveCollection = {
  slug: string;
  ariaCurrent: "page" | "location";
};

/** Scroll the active category link into view when clipped, unless persist-scroll has a saved position. */
function activeCategoryScrollInit(storageKey: string) {
  const keyJs = storageKey.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return raw(`data-init="(() => {
  try {
    if (localStorage.getItem('${keyJs}') != null) return;
  } catch (_) {}
  const nav = el.closest('#categories-nav');
  if (!nav) return;
  const link = el.getBoundingClientRect();
  const view = nav.getBoundingClientRect();
  if (link.bottom > view.bottom || link.top < view.top) {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }
})()"`);
}

export function Sidebar(collections: Collection[], activeCollection?: SidebarActiveCollection) {
  const persist = categoriesNavPersistScroll();

  return html`
    <nav
      id="categories-nav"
      class="sidebar"
      aria-label="Categories"
      ${persistScrollAttr(persist.storageKey)}
    >
      <h2>Choose a Category</h2>
      <ul role="list">
        ${collections.map((c) => {
          const isActive = activeCollection !== undefined && c.slug === activeCollection.slug;
          const ariaCurrent =
            isActive && activeCollection
              ? raw(`aria-current="${activeCollection.ariaCurrent}"`)
              : raw("");
          const scrollInit = isActive ? activeCategoryScrollInit(persist.storageKey) : raw("");
          return html`
            <li>
              <a href="/${c.slug}" ${ariaCurrent} ${scrollInit}>${c.name}</a>
            </li>
          `;
        })}
      </ul>
    </nav>
  `;
}
