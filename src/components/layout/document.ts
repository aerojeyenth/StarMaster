import { html, raw } from "hono/html";
import type { Collection } from "../../db/queries";
import type { AuthUser } from "../../lib/auth";
import { DEFAULT_META_DESCRIPTION } from "../../lib/html";
import {
  categoriesNavPersistScroll,
  type PersistScrollTarget,
  persistScrollHeadSnippet,
  persistScrollRestoreSnippet,
} from "../../lib/persist-scroll";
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
  /**
   * Cart SSE channel. Omit for badge-only (default on every page).
   * Pass `"order-cart"` on /order so one body-level stream also receives
   * order-cart patches.
   */
  cartSseChannel?: "order-cart";
  breadcrumbs?: BreadcrumbItem[];
  activeCollectionSlug?: string;
  activeCollectionAriaCurrent?: SidebarActiveCollection["ariaCurrent"];
  /**
   * Extra scroll regions to restore (beyond the categories sidebar when
   * `withSidebar`). Each needs a matching `data-persist-scroll` on the element
   * and a restore snippet immediately after it in the page body if not listed
   * only for head pending.
   */
  persistScroll?: PersistScrollTarget[];
};

export function layout(opts: LayoutOpts) {
  const title = opts.title ? `${opts.title} | StarMaster` : "StarMaster";
  const description = opts.description ?? DEFAULT_META_DESCRIPTION;
  const withSidebar = opts.withSidebar !== false;
  const nonce = opts.nonce;
  // Server supplies a fallback only when the client has no $tabId yet.
  // Subsequent navigations keep the signal (and tab_id cookie); no DB involved.
  const tabIdAttr = raw(`data-signals:tab-id__ifmissing="'${opts.tabId}'"`);
  // Single body-level cart SSE. Query param only when the page needs
  // order-cart patches in addition to the badge.
  const cartSsePath =
    opts.cartSseChannel === "order-cart" ? "/api/sse/cart?channel=order-cart" : "/api/sse/cart";
  // Cart badge HTML is server-rendered; SSE is only for live updates. Start after
  // load so the long-lived stream is not on Lighthouse's critical request chain.
  const cartSseAttr = raw(
    `data-init="@get('${cartSsePath}', { requestCancellation: window.sseController() })"`,
  );

  const activeCollection: SidebarActiveCollection | undefined =
    opts.activeCollectionSlug && opts.activeCollectionAriaCurrent
      ? { slug: opts.activeCollectionSlug, ariaCurrent: opts.activeCollectionAriaCurrent }
      : undefined;

  const sidebarPersist = withSidebar ? categoriesNavPersistScroll() : undefined;
  const persistScrollTargets: PersistScrollTarget[] = [
    ...(sidebarPersist ? [sidebarPersist] : []),
    ...(opts.persistScroll ?? []),
  ];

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
    ${persistScrollTargets.length > 0 ? persistScrollHeadSnippet(persistScrollTargets) : raw("")}
  </script>
  <link rel="preload" href="/styles.css?v=29" as="style" />
  <link rel="stylesheet" href="/styles.css?v=29" />
  <script type="module" nonce="${nonce}">
    if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
      import("/popover.min.js");
    }
  </script>
  <script src="/theme.js" defer></script>
</head>
<body
  ${tabIdAttr}
  ${cartSseAttr}
>
  <a href="#main-heading" class="skip-link visually-hidden">Skip to main content</a>
  ${Header(opts.user, opts.cartCount, withSidebar)}

  <div class="page ${withSidebar ? "with-sidebar" : ""}">
    ${
      withSidebar && sidebarPersist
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
        ${Sidebar(opts.collections, activeCollection)}
        ${persistScrollRestoreSnippet(nonce, sidebarPersist)}`
        : raw("")
    }
    <main id="main-content" class="main-content">
      ${opts.breadcrumbs?.length ? Breadcrumbs(opts.breadcrumbs) : raw("")}
      ${typeof opts.body === "string" ? raw(opts.body) : opts.body}
    </main>
  </div>

  ${Footer()}
  <script type="module" src="/datastar.js"></script>
  <script type="module" src="/datastar-persist-scroll.js"></script>
</body>
</html>`;
}
