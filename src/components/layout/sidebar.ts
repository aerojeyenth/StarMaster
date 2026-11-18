import { html } from "hono/html";
import type { Collection } from "../../db/queries";

export function Sidebar(collections: Collection[]) {
  return html`
    <nav class="sidebar" aria-label="Categories">
      <h2>Choose a Category</h2>
      <ul role="list">
        ${collections.map(
          (c) => html`
            <li>
              <a href="/${c.slug}">${c.name}</a>
            </li>
          `,
        )}
      </ul>
    </nav>
  `;
}
