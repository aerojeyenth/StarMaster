import { html } from "hono/html";

export function SearchBox() {
  return html`
    <search class="search-form">
      <form data-on:submit__prevent="0">
        <label for="site-search">
          <span class="visually-hidden">Search products</span>
          <input
            id="site-search"
            type="search"
            name="q"
            data-bind:q
            placeholder="Search SKUs, categories…"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
            enterkeyhint="search"
            role="combobox"
            aria-autocomplete="list"
            aria-controls="search-dropdown-results"
            aria-expanded="false"
            aria-haspopup="listbox"
            data-on:input__debounce.150ms="@get('/api/search')"
          />
          <button
            type="button"
            class="icon-btn search-clear-btn"
            aria-label="Clear search"
            data-on:click="const input=document.getElementById('site-search'); const list=document.getElementById('search-dropdown-results'); input.value=''; list.replaceChildren(); input.removeAttribute('aria-activedescendant'); input.setAttribute('aria-expanded','false'); input.focus();"
          ></button>
        </label>
        <div
          id="search-dropdown-results"
          role="listbox"
          aria-label="Search results"
        ></div>
      </form>
    </search>
  `;
}
