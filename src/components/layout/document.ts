import { html, raw } from "hono/html";
import type { Collection } from "../../db/queries";
import type { AuthUser } from "../../lib/auth";
import { CART_SSE_PATH } from "../../lib/datastar";
import { DEFAULT_META_DESCRIPTION } from "../../lib/html";
import { type BreadcrumbItem, Breadcrumbs } from "./breadcrumbs";
import { Footer } from "./footer";
import { Header } from "./header";
import { Sidebar, type SidebarActiveCollection } from "./sidebar";

export type LayoutOpts = {
  title?: string;
  /** Page summary for `<meta name="description">` and search snippets. */
  description?: string;
  user: AuthUser | null;
  tabId: string;
  /** CSP / Datastar CSP-mode nonce (new per full-page response). */
  nonce: string;
  cartCount: number;
  collections: Collection[];
  body: ReturnType<typeof html> | string;
  withSidebar?: boolean;
  breadcrumbs?: BreadcrumbItem[];
  activeCollectionSlug?: string;
  activeCollectionAriaCurrent?: SidebarActiveCollection["ariaCurrent"];
};

export function layout(opts: LayoutOpts) {
  const title = opts.title ? `${opts.title} | StarMaster` : "StarMaster";
  const description = opts.description ?? DEFAULT_META_DESCRIPTION;
  const withSidebar = opts.withSidebar !== false;
  const nonce = opts.nonce;
  // Server supplies a fallback only when the client has no $tabId yet.
  // Subsequent navigations keep the signal (and tab_id cookie); no DB involved.
  const tabIdAttr = raw(`data-signals:tab-id__ifmissing="'${opts.tabId}'"`);
  // Cart SSE lives on a pinned node so route morphs can omit data-init (see htmlRouteMorphShell).
  const cartSseAttr = raw(
    `data-init="@get('${CART_SSE_PATH}', { requestCancellation: window.sseController() })"`,
  );

  const activeCollection: SidebarActiveCollection | undefined =
    opts.activeCollectionSlug && opts.activeCollectionAriaCurrent
      ? { slug: opts.activeCollectionSlug, ariaCurrent: opts.activeCollectionAriaCurrent }
      : undefined;

  return html`<!doctype html>
<html lang="en" data-nonce="${nonce}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="description" content="${description}" />
  <title>${title}</title>
  <script nonce="${nonce}">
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
    (() => {
      if (window.__starmasterSseRouter) return;
      window.__starmasterSseRouter = true;
      const tabPayload = () => {
        const m = document.cookie.match(/(?:^|;\\s*)tab_id=([^;]+)/);
        return m ? JSON.stringify({ tabId: decodeURIComponent(m[1]) }) : "";
      };
      const navUrl = (path, replace) => {
        const q = new URLSearchParams({ path });
        if (replace) q.set("replaceHistory", "1");
        const d = tabPayload();
        if (d) q.set("datastar", d);
        return "/api/navigate?" + q;
      };
      const linkOk = (a, e) =>
        a instanceof HTMLAnchorElement &&
        !e.defaultPrevented &&
        e.button === 0 &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.altKey &&
        (!a.target || a.target === "_self") &&
        !a.hasAttribute("download") &&
        !a.getAttribute("rel")?.includes("external");
      const pathOf = (href) => {
        try {
          const u = new URL(href, location.href);
          if (u.origin !== location.origin) return null;
          const p = u.pathname + u.search;
          return p.startsWith("/api/") ? null : p;
        } catch {
          return null;
        }
      };
      const navFetch = (path, replace) =>
        fetch(navUrl(path, replace), {
          method: "GET",
          headers: { "Datastar-Request": "true" },
          credentials: "same-origin",
        }).then((r) => {
          if (r.status === 404 || r.status !== 204) throw new Error(String(r.status));
          const nt = r.headers.get("X-StarMaster-Title");
          if (nt) document.title = nt;
        });
      const go = async (path, replace) => {
        try {
          await navFetch(path, replace);
          const t = document.title;
          if (replace) history.replaceState({ ssePath: path }, t, path);
          else history.pushState({ ssePath: path }, t, path);
        } catch {
          location.assign(path);
        }
      };
      let popLock = false;
      addEventListener(
        "click",
        (e) => {
          const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
          if (!a || !linkOk(a, e)) return;
          const p = pathOf(a.href);
          if (!p || p === location.pathname + location.search) return;
          e.preventDefault();
          void go(p, false);
        },
        true,
      );
      addEventListener("popstate", () => {
        if (popLock) return;
        popLock = true;
        const p = location.pathname + location.search;
        navFetch(p, true)
          .catch(() => location.reload())
          .finally(() => {
            popLock = false;
          });
      });
    })();
  </script>
  <link rel="preload" href="/styles.css?v=17" as="style" />
  <link rel="stylesheet" href="/styles.css?v=17" />
  <script type="module" nonce="${nonce}">
    if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
      import("/popover.min.js");
    }
  </script>
  <script src="/theme.js" defer></script>
</head>
<body ${tabIdAttr}>
  <div
    id="starmaster-sse-lifecycle"
    hidden
    aria-hidden="true"
    ${cartSseAttr}
  ></div>
  <div id="starmaster-app" class="starmaster-app">
  <a href="#main-heading" class="skip-link visually-hidden">Skip to main content</a>
  ${Header(opts.user, opts.cartCount, withSidebar)}

  <div class="page ${withSidebar ? "with-sidebar" : ""}">
    ${
      withSidebar
        ? html`<label for="sidebar-toggle" class="visually-hidden"
          >Categories menu</label
        >
        <input
          type="checkbox"
          id="sidebar-toggle"
          class="visually-hidden sidebar-toggle-input"
          aria-controls="categories-nav"
        />
        <label class="sidebar-scrim" for="sidebar-toggle">
          <span class="visually-hidden">Close categories</span>
        </label>
        ${Sidebar(opts.collections, activeCollection)}`
        : raw("")
    }
    <main id="main-content" class="main-content">
      ${opts.breadcrumbs?.length ? Breadcrumbs(opts.breadcrumbs) : raw("")}
      ${typeof opts.body === "string" ? raw(opts.body) : opts.body}
    </main>
  </div>

  ${Footer()}
  </div>
  <script type="module" src="/datastar.js"></script>
</body>
</html>`;
}
