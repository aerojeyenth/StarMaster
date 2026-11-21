import { html, raw } from "hono/html";
import type { Collection } from "../../db/queries";
import { categoriesNavPersistScroll, persistScrollAttr } from "../../lib/persist-scroll";
import { starNavigateAttr } from "../../lib/star-nav";

export type SidebarActiveCollection = {
  slug: string;
  ariaCurrent: "page" | "location";
};

/** Scroll the active category link into view only when clipped by `#categories-nav`. */
const activeCategoryScrollInit = raw(`data-init="(() => {
  const nav = el.closest('#categories-nav');
  if (!nav) return;
  const link = el.getBoundingClientRect();
  const view = nav.getBoundingClientRect();
  if (link.bottom > view.bottom || link.top < view.top) {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
  }
})()"`);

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
          const scrollInit = isActive ? activeCategoryScrollInit : raw("");
          return html`
            <li>
              <a href="/${c.slug}" ${starNavigateAttr()} ${ariaCurrent} ${scrollInit}>${c.name}</a>
            </li>
          `;
        })}
      </ul>
    </nav>
  `;
}
