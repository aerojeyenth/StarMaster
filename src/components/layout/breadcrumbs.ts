import { html, raw } from "hono/html";

export type BreadcrumbItem = {
  label: string;
  href: string;
};

export function Breadcrumbs(items: BreadcrumbItem[]) {
  if (items.length === 0) return html``;

  const lastIndex = items.length - 1;

  return html`
    <nav class="breadcrumb" aria-label="Breadcrumbs">
      <ol>
        ${items.map(
          (item, index) => html`
            <li>
              <a
                href="${item.href}"
                ${index === lastIndex ? raw('aria-current="page"') : raw("")}
              >
                ${item.label}
              </a>
            </li>
          `,
        )}
      </ol>
    </nav>
  `;
}
