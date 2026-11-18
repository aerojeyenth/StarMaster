import { html, raw } from "hono/html";
import type { AuthUser } from "../../lib/auth";
import type { Collection } from "../../db/queries";
import { Footer } from "./footer";
import { Header } from "./header";
import { Sidebar } from "./sidebar";

export type LayoutOpts = {
  title?: string;
  user: AuthUser | null;
  tabId: string;
  /** CSP / Datastar CSP-mode nonce (new per full-page response). */
  nonce: string;
  cartCount: number;
  collections: Collection[];
  body: ReturnType<typeof html> | string;
  withSidebar?: boolean;
};

export function layout(opts: LayoutOpts) {
  const title = opts.title ? `${opts.title} | StarMaster` : "StarMaster";
  const withSidebar = opts.withSidebar !== false;
  const nonce = opts.nonce;
  // Server supplies a fallback only when the client has no $tabId yet.
  // Subsequent navigations keep the signal (and tab_id cookie); no DB involved.
  const tabIdAttr = raw(
    `data-signals:tab-id__ifmissing="'${opts.tabId}'"`,
  );

  return html`<!doctype html>
<html lang="en" data-nonce="${nonce}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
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
  </script>
  <link rel="stylesheet" href="/styles.css" />
  <script type="module" src="/datastar.js"></script>
  <script type="module" nonce="${nonce}">
    if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
      import("/popover.min.js");
    }
  </script>
  <script src="/theme.js" defer></script>
</head>
<body
  ${tabIdAttr}
  ${raw(`data-init="@get('/api/sse/cart', { openWhenHidden: false, requestCancellation: window.sseController() })"`)}
>
  <a href="#main-heading" class="skip-link visually-hidden">Skip to main content</a>
  ${Header(opts.user, opts.cartCount)}

  <div class="page ${withSidebar ? "with-sidebar" : ""}">
    ${withSidebar ? Sidebar(opts.collections) : raw("")}
    <main id="main-content" class="main-content">
      ${typeof opts.body === "string" ? raw(opts.body) : opts.body}
    </main>
  </div>

  ${Footer()}
</body>
</html>`;
}
