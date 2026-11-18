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

function authPopover(user: AuthUser | null) {
  if (isRegisteredUser(user)) {
    return html`
      <details class="auth-popover">
        <summary>${user.username}</summary>
        <div class="auth-panel">
          <form method="post" action="/auth/logout">
            <button type="submit" class="btn-outline">Sign Out</button>
          </form>
        </div>
      </details>
    `;
  }

  return html`
    <details class="auth-popover">
      <summary>Log in</summary>
      <div class="auth-panel">
        <p class="auth-title">Log in</p>
        <form method="post" action="/auth/login" class="auth-form">
          <input
            type="text"
            name="username"
            placeholder="Username"
            autocomplete="username"
            required
            maxlength="50"
          />
          <input
            type="password"
            name="password"
            placeholder="Password"
            autocomplete="current-password"
            required
            maxlength="100"
          />
          <button type="submit" class="btn-primary" formaction="/auth/login">
            Log in
          </button>
          <button type="submit" class="btn-outline" formaction="/auth/signup">
            Create login
          </button>
        </form>
      </div>
    </details>
  `;
}

function searchBox() {
  return html`
    <form
      role="search"
      class="search-form"
      data-on:submit__prevent="0"
    >
      <input
        type="search"
        name="q"
        placeholder="Search..."
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        data-on:input__debounce.150ms="@get('/api/search', { contentType: 'form' })"
        data-on:keydown="const items=[...document.querySelectorAll('#search-dropdown-results .search-item')]; if(!items.length) return; let i=items.findIndex(el=>el.classList.contains('active')); if(evt.key==='ArrowDown'){evt.preventDefault(); i=Math.min(items.length-1,i+1); items.forEach(el=>el.classList.remove('active')); items[i]?.classList.add('active');} else if(evt.key==='ArrowUp'){evt.preventDefault(); i=Math.max(0,i-1); items.forEach(el=>el.classList.remove('active')); items[i]?.classList.add('active');} else if(evt.key==='Enter' && i>=0){evt.preventDefault(); items[i]?.click();} else if(evt.key==='Escape'){document.getElementById('search-dropdown-results').innerHTML='';}"
      />
      <div id="search-dropdown-results"></div>
    </form>
  `;
}

function sidebar(collections: Collection[]) {
  return html`
    <aside class="sidebar">
      <h2>Choose a Category</h2>
      <ul>
        ${collections.map(
          (c) => html`
            <li>
              <a href="/${c.slug}">${c.name}</a>
            </li>
          `,
        )}
      </ul>
    </aside>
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
  <title>${title}</title>
  <script>
    (() => {
      const stored = localStorage.getItem("starmaster_theme");
      const theme =
        stored === "light" || stored === "dark"
          ? stored
          : window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light";
      document.documentElement.setAttribute("data-theme", theme);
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
  <script src="/theme.js" defer></script>
</head>
<body
  ${tabIdAttr}
  ${raw(`data-init="@get('/api/sse/cart', { openWhenHidden: true, requestCancellation: window.sseController() })"`)}
>
  <header class="site-header">
    <div class="header-top">
      ${authPopover(opts.user)}
    </div>
    <div class="header-main">
      <a href="/" class="logo">StarMaster</a>
      <div class="header-tools">
        ${searchBox()}
        <div class="header-links">
          <a href="/order" class="order-link">
            ORDER
            ${raw(cartBadgeHtml(opts.cartCount))}
          </a>
          <a href="/order-history" class="history-link desktop-only">ORDER HISTORY</a>
          <a href="/order-history" class="history-link mobile-only" aria-label="Order History">☰</a>
        </div>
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
