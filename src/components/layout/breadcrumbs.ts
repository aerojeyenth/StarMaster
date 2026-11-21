import { html, raw } from "hono/html";
import { starNavigateAttr } from "../../lib/star-nav";

export type BreadcrumbItem = {
  label: string;
  href: string;
};

function crumbLinkClass(item: BreadcrumbItem): string {
  return item.href === "/" && item.label === "Home" ? "icon-start breadcrumb-home-link" : "";
}

export function Breadcrumbs(items: BreadcrumbItem[]) {
  if (items.length === 0) return html``;

  const lastIndex = items.length - 1;

  return html`
    <nav class="breadcrumb" aria-label="Breadcrumbs">
      <ol>
        ${items.map((item, index) => {
          const linkClass = crumbLinkClass(item);
          return html`
            <li>
              <a
                href="${item.href}"
                ${starNavigateAttr()}
                class="${linkClass}"
                title="${item.label}"
                ${index === lastIndex ? raw('aria-current="page"') : raw("")}
              >
                ${item.label}
              </a>
            </li>
          `;
        })}
      </ol>
    </nav>
  `;
}
