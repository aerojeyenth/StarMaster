import { html, raw } from "hono/html";
import { isRegisteredUser, type AuthUser } from "../lib/auth";
import type { Collection } from "../db/queries";
import { cartBadgeHtml } from "./cart-orders";

export type LayoutOpts = {
  title?: string;
  user: AuthUser | null;
  tabId: string;
  cartCount: number;
  collections: Collection[];
  body: ReturnType<typeof html> | string;
  withSidebar?: boolean;
};

function usernameField(id: string) {
  return html`
    <div class="field">
      <label for="${id}">Username</label>
      <input
        id="${id}"
        type="text"
        name="username"
        autocomplete="username"
        autocorrect="off"
        autocapitalize="none"
        spellcheck="false"
        enterkeyhint="next"
        required
        maxlength="50"
      />
    </div>
  `;
}

function passwordField(id: string, autocomplete: "current-password" | "new-password") {
  return html`
    <div class="field">
      <label for="${id}">Password</label>
      <input
        id="${id}"
        type="password"
        name="password"
        autocomplete="${autocomplete}"
        enterkeyhint="done"
        required
        maxlength="100"
      />
    </div>
  `;
}

function authPopover(user: AuthUser | null) {
  if (isRegisteredUser(user)) {
    return html`
      <div class="auth-popover">
        <button
          type="button"
          class="auth-trigger"
          popovertarget="auth-panel"
          style="anchor-name: --auth-trigger"
        >
          ${user.username}
        </button>
        <div
          id="auth-panel"
          class="auth-panel anchored-overlay"
          popover="auto"
          style="position-anchor: --auth-trigger"
        >
          <form method="post" action="/auth/logout">
            <button type="submit" class="btn-outline">Sign Out</button>
          </form>
        </div>
      </div>
    `;
  }

  return html`
    <div class="auth-popover">
      <button
        type="button"
        class="auth-trigger"
        popovertarget="auth-panel"
        style="anchor-name: --auth-trigger"
      >
        Log in
      </button>
      <div
        id="auth-panel"
        class="auth-panel anchored-overlay"
        popover="auto"
        style="position-anchor: --auth-trigger"
      >
        <p class="auth-title" id="auth-panel-title">Log in</p>
        <form
          method="post"
          action="/auth/login"
          class="auth-form"
          aria-labelledby="auth-panel-title"
        >
          ${usernameField("auth-login-username")}
          ${passwordField("auth-login-password", "current-password")}
          <button type="submit" class="btn-primary">Log in</button>
        </form>
        <p class="auth-title" id="auth-signup-title">Create login</p>
        <form
          method="post"
          action="/auth/signup"
          class="auth-form"
          aria-labelledby="auth-signup-title"
        >
          ${usernameField("auth-signup-username")}
          ${passwordField("auth-signup-password", "new-password")}
          <button type="submit" class="btn-outline">Create login</button>
        </form>
      </div>
    </div>
  `;
}

function searchBox() {
  return html`
    <search class="search-form">
      <form data-on:submit__prevent="0">
        <label for="site-search">
          <span class="visually-hidden">Search products</span>
          <input
            id="site-search"
            type="search"
            name="q"
            placeholder="Search..."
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
            data-on:input__debounce.150ms="@get('/api/search', { contentType: 'form' })"
            data-on:keydown="const list=document.getElementById('search-dropdown-results'); const items=[...list.querySelectorAll('[role=option]:not([aria-disabled])')]; if(!items.length) return; let i=items.findIndex(el=>el.id && el.id===evt.target.getAttribute('aria-activedescendant')); if(evt.key==='ArrowDown'){evt.preventDefault(); i=Math.min(items.length-1,i+1); items.forEach(el=>el.classList.remove('active')); items[i]?.classList.add('active'); if(items[i]) evt.target.setAttribute('aria-activedescendant', items[i].id);} else if(evt.key==='ArrowUp'){evt.preventDefault(); i=Math.max(0,i<0?0:i-1); items.forEach(el=>el.classList.remove('active')); items[i]?.classList.add('active'); if(items[i]) evt.target.setAttribute('aria-activedescendant', items[i].id);} else if(evt.key==='Enter' && i>=0){evt.preventDefault(); items[i]?.click();} else if(evt.key==='Escape'){list.innerHTML=''; evt.target.removeAttribute('aria-activedescendant'); evt.target.setAttribute('aria-expanded','false');}"
          />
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

function sidebar(collections: Collection[]) {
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

export function layout(opts: LayoutOpts) {
  const title = opts.title ? `${opts.title} | StarMaster` : "StarMaster";
  const withSidebar = opts.withSidebar !== false;
  // Server supplies a fallback only when the client has no $tabId yet.
  // Subsequent navigations keep the signal (and tab_id cookie); no DB involved.
  const tabIdAttr = raw(
    `data-signals:tab-id__ifmissing="'${opts.tabId}'"`,
  );

  return html`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>${title}</title>
  <script>
    (() => {
      try {
        const stored = localStorage.getItem("starmaster_theme");
        const meta = document.querySelector('meta[name="color-scheme"]');
        if (meta && (stored === "light" || stored === "dark")) {
          meta.content = stored;
        }
      } catch (_) {}
    })();
    // Long-lived SSE fetches must not outlive the page: Chrome caps HTTP/1.1
    // at 6 connections per host, and streams kept alive by pages in the
    // back/forward cache would otherwise block navigation after ~6 pages.
    (() => {
      const controllers = new Set();
      window.sseController = () => {
        const controller = new AbortController();
        controllers.add(controller);
        return controller;
      };
      addEventListener("pagehide", () => {
        for (const controller of controllers) controller.abort();
        controllers.clear();
      });
      addEventListener("pageshow", (event) => {
        if (event.persisted) location.reload();
      });
    })();
  </script>
  <link rel="stylesheet" href="/styles.css" />
  <script type="module" src="https://cdn.jsdelivr.net/gh/starfederation/datastar@v1.0.5/bundles/datastar.js"></script>
  <script type="module">
    if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
      import("https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js");
    }
  </script>
  <script src="/theme.js" defer></script>
</head>
<body
  ${tabIdAttr}
  ${raw(`data-init="@get('/api/sse/cart', { openWhenHidden: true, requestCancellation: window.sseController() })"`)}
>
  <a href="#main-heading" class="skip-link visually-hidden">Skip to main content</a>
  <header class="site-header">
    <div class="header-top">
      ${authPopover(opts.user)}
    </div>
    <div class="header-main">
      <a href="/" class="logo">StarMaster</a>
      <div class="header-tools">
        ${searchBox()}
        <nav class="header-links" aria-label="Orders">
          <a href="/order" class="order-link">
            ORDER
            ${raw(cartBadgeHtml(opts.cartCount))}
          </a>
          <a href="/order-history" class="history-link desktop-only">ORDER HISTORY</a>
          <a href="/order-history" class="history-link mobile-only">
            <span aria-hidden="true">☰</span>
            <span class="visually-hidden">Order History</span>
          </a>
        </nav>
      </div>
    </div>
  </header>

  <div class="page ${withSidebar ? "with-sidebar" : ""}">
    ${withSidebar ? sidebar(opts.collections) : raw("")}
    <main id="main-content" class="main-content">
      ${typeof opts.body === "string" ? raw(opts.body) : opts.body}
    </main>
  </div>

  <footer class="site-footer">
    <div class="footer-links">
      <span>Home</span><span>|</span>
      <span>FAQ</span><span>|</span>
      <span>Returns</span><span>|</span>
      <span>Careers</span><span>|</span>
      <span>Contact</span>
    </div>
    <div class="footer-note">
      <span>
        By using this website, you agree to check out the
        <a href="https://github.com/ethanniser/NextFaster" target="_blank" rel="noreferrer">Source Code</a>
      </span>
      <button
        type="button"
        class="theme-toggle"
        id="theme-toggle"
        aria-pressed="false"
        aria-label="Switch to dark mode"
      >
        Dark mode
      </button>
    </div>
  </footer>
</body>
</html>`;
}
