import type { SearchHit } from "../../db/queries";
import type { LivePatch } from "../../lib/datastar";
import { imgSrc } from "../../lib/images";

export function SearchResultsHtml(results: Array<SearchHit & { href: string }>): string {
  if (results.length === 0) {
    return `<div id="search-dropdown-results" role="listbox" aria-label="Search results"><div class="search-empty" role="option" aria-disabled="true">No results found</div></div>`;
  }

  const items = results
    .map(
      (item, index) => `
      <a
        class="search-item"
        id="search-option-${index}"
        role="option"
        href="${item.href}"
      >
        <img
          src="${imgSrc(item.image_url, { width: 40, quality: 65 })}"
          alt=""
          width="40"
          height="40"
          loading="eager"
          decoding="async"
        />
        <span>${escapeHtml(item.name)}</span>
      </a>`,
    )
    .join("");

  return `<div id="search-dropdown-results" role="listbox" aria-label="Search results">${items}</div>`;
}

export function EmptySearchResultsHtml(): string {
  return `<div id="search-dropdown-results" role="listbox" aria-label="Search results"></div>`;
}

/** Live `/live` fan-out on `page:${pageInstanceId}`; `replace` targets `#search-dropdown-results`. */
export function liveSearchDropdownPatch(html: string): LivePatch {
  return {
    topic: "search.dropdown",
    html,
    mode: "replace",
  };
}

function escapeHtml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
