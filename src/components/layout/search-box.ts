import { html } from "hono/html";

export function SearchBox() {
  return html`
    <search class="search-form">
      <form data-signals:search-armed="false" data-on:submit__prevent="0">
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
            data-on:focus__once="searchArmed = true"
            data-on:input__debounce.150ms="searchArmed && @get('/api/search')"
            data-on:keydown="if(!searchArmed) return; const list=document.getElementById('search-dropdown-results'); const items=[...list.querySelectorAll('[role=option]:not([aria-disabled])')]; if(!items.length) return; let i=items.findIndex(el=>el.id && el.id===evt.target.getAttribute('aria-activedescendant')); if(evt.key==='ArrowDown'){evt.preventDefault(); i=Math.min(items.length-1,i+1); items.forEach(el=>el.classList.remove('active')); items[i]?.classList.add('active'); if(items[i]){evt.target.setAttribute('aria-activedescendant', items[i].id);items[i].scrollIntoView({block:'nearest'});}} else if(evt.key==='ArrowUp'){evt.preventDefault(); i=Math.max(0,i<0?0:i-1); items.forEach(el=>el.classList.remove('active')); items[i]?.classList.add('active'); if(items[i]){evt.target.setAttribute('aria-activedescendant', items[i].id);items[i].scrollIntoView({block:'nearest'});}} else if(evt.key==='Enter' && i>=0){evt.preventDefault(); items[i]?.click();} else if(evt.key==='Escape'){list.replaceChildren(); evt.target.removeAttribute('aria-activedescendant'); evt.target.setAttribute('aria-expanded','false');}"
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
