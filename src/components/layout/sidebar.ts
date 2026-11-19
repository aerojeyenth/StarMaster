import { html, raw } from "hono/html";
import type { Collection } from "../../db/queries";

export type SidebarActiveCollection = {
  slug: string;
  ariaCurrent: "page" | "location";
};

export function Sidebar(collections: Collection[], activeCollection?: SidebarActiveCollection) {
  return html`
    <nav id="categories-nav" class="sidebar" aria-label="Categories">
      <h2>Choose a Category</h2>
      <ul role="list">
        ${collections.map((c) => {
          const isActive = activeCollection !== undefined && c.slug === activeCollection.slug;
          const ariaCurrent =
            isActive && activeCollection
              ? raw(`aria-current="${activeCollection.ariaCurrent}"`)
              : raw("");
          return html`
            <li>
              <a href="/${c.slug}" ${ariaCurrent}>${c.name}</a>
            </li>
          `;
        })}
      </ul>
    </nav>
  `;
}
