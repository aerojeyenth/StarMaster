import { html, raw } from "hono/html";
import type { Collection } from "../../db/queries";
import type { AuthUser } from "../../lib/auth";
import {
  absoluteStaticSrc,
  appOrigin,
  canonicalUrl,
  cdnPreconnectOrigins,
  highlightJsCdnAsset,
  highlightJsThemeStylesheet,
  staticSrc,
  UMAMI_ORIGIN,
  UMAMI_WEBSITE_ID,
  umamiAnalyticsEnabled,
} from "../../lib/cdn";
import { DEFAULT_META_DESCRIPTION } from "../../lib/html";
import { type LiveProfile, liveSubscribePath } from "../../lib/live-profile";
import {
  getCriticalCssText,
  getStylesheetText,
  type MinifiedStylesheet,
} from "../../lib/minified-styles";
import {
  categoriesNavPersistScroll,
  type PersistScrollTarget,
  persistScrollHeadSnippet,
  persistScrollPluginSnippet,
  persistScrollRestoreSnippet,
} from "../../lib/persist-scroll";
import { STYLES_CACHE_VERSION } from "../../lib/styles-cache-version";
import { type BreadcrumbItem, Breadcrumbs } from "./breadcrumbs";
import { Footer } from "./footer";
import { Header } from "./header";
import { Sidebar, type SidebarActiveCollection } from "./sidebar";

export type LayoutChromeOpts = {
  title?: string;
  description?: string;
  /** Request pathname for `<link rel="canonical">` / `og:url` (defaults to `/`). */
  canonicalPath?: string;
  user: AuthUser | null;
  tabId: string;
  pageInstanceId: string;
  nonce: string;
  cartCount: number;
  collections: Collection[];
  withSidebar?: boolean;
  liveProfile?: LiveProfile;
  breadcrumbs?: BreadcrumbItem[];
  activeCollectionSlug?: string;
  activeCollectionAriaCurrent?: SidebarActiveCollection["ariaCurrent"];
  persistScroll?: PersistScrollTarget[];
  /** Sticky header with logo only — no search, cart, or auth. */
  logoOnlyHeader?: boolean;
  /** Subscribe to `GET /live` on `<body>` (cart badge, etc.). */
  liveSubscribe?: boolean;
  /** Replace default `datastar.js` entry with `datastar-intl.js` where markup uses `@intl`. */
  datastarIntl?: boolean;
  /** Load highlight.js from cdnjs (e.g. architecture code samples). */
  highlightJs?: boolean;
  /** Extra stylesheets loaded after shared `styles.css` (page-only CSS). */
  pageStyles?: (
    | "architecture"
    | "analytics"
    | "wishlist"
    | "product"
    | "order"
    | "order-history"
    | "catalog-list"
  )[];
  /** LCP candidate image URL for early `<link rel="preload" as="image">`. */
  lcpImageUrl?: string;
  /**
   * Set on speculative prefetch/prerender responses. The script runs only when
   * that document is shown, which is when the view should count.
   */
  recordViewOnShow?: boolean;
};

export type LayoutOpts = LayoutChromeOpts & {
  body: ReturnType<typeof html> | string;
};

function resolveLayout(opts: LayoutChromeOpts) {
  const title = opts.title
    ? `${opts.title} | StarMaster`
    : "StarMaster — fast open-source catalog with 1M+ products";
  const description = opts.description ?? DEFAULT_META_DESCRIPTION;
  const canonical = canonicalUrl(opts.canonicalPath ?? "/");
  const origin = appOrigin();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: title,
    description,
    url: canonical,
    isPartOf: {
      "@type": "WebSite",
      name: "StarMaster",
      url: origin,
      description: DEFAULT_META_DESCRIPTION,
      inLanguage: "en-US",
    },
  };
  const logoOnlyHeader = opts.logoOnlyHeader === true;
  const withSidebar = opts.withSidebar !== false;
  const categoryNav = !logoOnlyHeader;
  const nonce = opts.nonce;
  const tabIdAttr = raw(`data-signals:tab-id__ifmissing="'${opts.tabId}'"`);
  const pageInstanceAttr = raw(
    `data-signals:page-instance-id__ifmissing="'${opts.pageInstanceId}'"`,
  );
  const liveSubscribe = opts.liveSubscribe !== false;
  const livePath = liveSubscribePath(opts.liveProfile ?? "default");
  const liveSseAttr = liveSubscribe ? raw(`data-init="@get('${livePath}')"`) : raw("");

  const activeCollection: SidebarActiveCollection | undefined =
    opts.activeCollectionSlug && opts.activeCollectionAriaCurrent
      ? { slug: opts.activeCollectionSlug, ariaCurrent: opts.activeCollectionAriaCurrent }
      : undefined;

  const sidebarPersist = categoryNav ? categoriesNavPersistScroll() : undefined;
  const pageClass = [
    "page",
    withSidebar ? "with-sidebar" : "",
    categoryNav && !withSidebar ? "with-category-nav" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const persistScrollTargets: PersistScrollTarget[] = [
    ...(sidebarPersist ? [sidebarPersist] : []),
    ...(opts.persistScroll ?? []),
  ];
  const needsPersistScrollPlugin = persistScrollTargets.length > 0;
  const needsIntlPlugin = opts.datastarIntl === true;
  const pageStyles = opts.pageStyles ?? [];
  const stylesHref = staticSrc("styles.css", STYLES_CACHE_VERSION);
  const pageStyleHrefs = pageStyles.map((name) => staticSrc(`${name}.css`, STYLES_CACHE_VERSION));
  /** Only the large shared sheet is deferred; page sheets are inlined (or blocking fallback). */
  const deferredStylePreloads = [
    html`<link
      rel="preload"
      href="${stylesHref}"
      as="style"
      data-deferred-css
    />`,
  ];
  const deferredStyleNoscript = [
    html`<link rel="stylesheet" href="${stylesHref}" />`,
    ...pageStyleHrefs.map((href) => html`<link rel="stylesheet" href="${href}" />`),
  ];
  const criticalCss = getCriticalCssText();
  const pageCssText = pageStyles
    .map((name) => getStylesheetText(`${name}.css` as MinifiedStylesheet))
    .filter(Boolean)
    .join("\n");
  const lcpImageUrl = opts.lcpImageUrl?.trim() || "";

  return {
    opts,
    title,
    description,
    canonical,
    jsonLd,
    logoOnlyHeader,
    withSidebar,
    categoryNav,
    nonce,
    tabIdAttr,
    pageInstanceAttr,
    liveSseAttr,
    activeCollection,
    sidebarPersist,
    pageClass,
    persistScrollTargets,
    needsPersistScrollPlugin,
    needsIntlPlugin,
    pageStyles,
    stylesHref,
    pageStyleHrefs,
    deferredStylePreloads,
    deferredStyleNoscript,
    criticalCss,
    pageCssText,
    lcpImageUrl,
  };
}

type ResolvedLayout = ReturnType<typeof resolveLayout>;

/** `<!doctype>` through `</head>` — safe to flush before rendering page body. */
export function layoutHead(opts: LayoutChromeOpts) {
  return layoutHeadFrom(resolveLayout(opts));
}

function datastarRuntimeSrc(needsIntlPlugin: boolean): string {
  return needsIntlPlugin ? staticSrc("datastar-intl.js") : staticSrc("datastar.js");
}

function interestPopoverPolyfillScript(nonce: string) {
  return html`<script type="module" nonce="${nonce}">
    if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
      await import(${raw(JSON.stringify(staticSrc("popover.min.js")))});
    }
    if (!("interestForElement" in HTMLButtonElement.prototype)) {
      const probe = document.createElement("div");
      probe.popover = "hint";
      const hintNative = probe.popover === "hint";
      for (const trigger of document.querySelectorAll("[interestfor]")) {
        const hintId = trigger.getAttribute("interestfor");
        const hint = hintId ? document.getElementById(hintId) : null;
        if (!(hint instanceof HTMLElement) || hint.getAttribute("popover") !== "hint") continue;
        let hideTimer = 0;
        let pressTimer = 0;
        const open = () => {
          window.clearTimeout(hideTimer);
          if (hint.matches(":popover-open")) return;
          try {
            hint.showPopover({ source: trigger });
          } catch {
            hint.showPopover();
          }
        };
        const queueClose = () => {
          window.clearTimeout(hideTimer);
          hideTimer = window.setTimeout(() => {
            if (hint.matches(":popover-open")) hint.hidePopover();
          }, 120);
        };
        trigger.addEventListener("pointerenter", open);
        trigger.addEventListener("focus", open);
        trigger.addEventListener("pointerleave", queueClose);
        trigger.addEventListener("blur", queueClose);
        hint.addEventListener("pointerenter", () => window.clearTimeout(hideTimer));
        hint.addEventListener("pointerleave", queueClose);
        trigger.addEventListener("pointerdown", (event) => {
          if (event.pointerType === "mouse") return;
          pressTimer = window.setTimeout(open, 500);
        });
        const clearPress = () => window.clearTimeout(pressTimer);
        trigger.addEventListener("pointerup", clearPress);
        trigger.addEventListener("pointercancel", clearPress);
        if (!hintNative) {
          document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && hint.matches(":popover-open")) hint.hidePopover();
          });
        }
      }
    }
  </script>`;
}

function layoutHeadFrom(p: ResolvedLayout) {
  const {
    opts,
    title,
    description,
    canonical,
    jsonLd,
    nonce,
    persistScrollTargets,
    stylesHref,
    pageStyleHrefs,
    deferredStylePreloads,
    deferredStyleNoscript,
    criticalCss,
    pageCssText,
    lcpImageUrl,
    needsIntlPlugin,
  } = p;

  const datastarSrc = datastarRuntimeSrc(needsIntlPlugin);

  return html`<!doctype html>
<html lang="en" data-nonce="${nonce}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#e8e6e0" />
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a0b0d" />
  <meta name="description" content="${description}" />
  <title>${title}</title>
  <link rel="canonical" href="${canonical}" />
  <meta property="og:type" content="website" />
  <meta property="og:locale" content="en_US" />
  <meta property="og:site_name" content="StarMaster" />
  <meta property="og:title" content="${title}" />
  <meta property="og:description" content="${description}" />
  <meta property="og:url" content="${canonical}" />
  <meta property="og:image" content="${absoluteStaticSrc("og.png")}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${title}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:site" content="@aerojeyenth" />
  <meta name="twitter:title" content="${title}" />
  <meta name="twitter:description" content="${description}" />
  <meta name="twitter:image" content="${absoluteStaticSrc("og.png")}" />
  <meta name="twitter:image:alt" content="${title}" />
  <link rel="icon" href="${staticSrc("favicon.svg")}" type="image/svg+xml" sizes="any" />
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
  <link rel="manifest" href="/site.webmanifest" />
  ${cdnPreconnectOrigins().flatMap((origin) => [
    html`<link rel="preconnect" href="${origin}" />`,
    html`<link rel="preconnect" href="${origin}" crossorigin />`,
  ])}
  ${
    lcpImageUrl
      ? html`<link
          rel="preload"
          as="image"
          type="image/webp"
          href="${lcpImageUrl}"
          fetchpriority="high"
        />`
      : raw("")
  }
  <script type="application/ld+json" nonce="${nonce}">
    ${raw(JSON.stringify(jsonLd))}
  </script>
  <script type="importmap" nonce="${nonce}">
    ${raw(
      JSON.stringify({
        imports: { datastar: staticSrc("datastar.js") },
      }),
    )}
  </script>
  <script type="speculationrules" nonce="${nonce}">
  {
    "tag": "starmaster-prefetch",
    "prefetch": [
      {
        "where": {
          "and": [
            { "href_matches": "/*" },
            {
              "not": {
                "href_matches": [
                  "/api/*",
                  "/live",
                  "/analytics/stream",
                  "/healthz",
                  "/healthz/*",
                  "/img/*",
                  "/order",
                  "/order-history"
                ]
              }
            },
            { "not": { "selector_matches": ".no-prefetch" } },
            { "not": { "selector_matches": "[data-no-prefetch]" } },
            { "not": { "selector_matches": "[rel~=nofollow]" } }
          ]
        },
        "eagerness": "moderate"
      }
    ]
  }
</script>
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
    ${persistScrollTargets.length > 0 ? persistScrollHeadSnippet(persistScrollTargets) : raw("")}
  </script>
  ${
    criticalCss
      ? html`<style>
          ${raw(criticalCss)}
        </style>`
      : html`<link rel="stylesheet" href="${stylesHref}" />`
  }
  ${
    criticalCss
      ? html`${deferredStylePreloads}
          <script nonce="${nonce}">
            (() => {
              for (const link of document.querySelectorAll(
                'link[rel="preload"][as="style"][data-deferred-css]',
              )) {
                link.rel = "stylesheet";
              }
            })();
          </script>
          ${
            pageCssText
              ? html`<style>
                  ${raw(pageCssText)}
                </style>`
              : html`${pageStyleHrefs.map(
                  (href) => html`<link rel="stylesheet" href="${href}" />`,
                )}`
          }
          <noscript>
            ${deferredStyleNoscript}
          </noscript>`
      : html`${pageStyleHrefs.map((href) => html`<link rel="stylesheet" href="${href}" />`)}`
  }
  <link rel="modulepreload" href="${staticSrc("datastar.js")}" crossorigin fetchpriority="low" />
  ${
    needsIntlPlugin
      ? html`<link rel="modulepreload" href="${staticSrc("datastar-intl.js")}" crossorigin fetchpriority="low" />`
      : raw("")
  }
  <script type="module" src="${datastarSrc}" crossorigin></script>
  ${
    opts.highlightJs === true
      ? html`<script nonce="${nonce}">
          (() => {
            const hljsLight = ${raw(JSON.stringify(highlightJsThemeStylesheet("light")))};
            const hljsDark = ${raw(JSON.stringify(highlightJsThemeStylesheet("dark")))};
            function resolvedTheme() {
              const meta = document.querySelector('meta[name="color-scheme"]');
              const content = meta?.getAttribute("content");
              if (content === "dark") return "dark";
              if (content === "light") return "light";
              return window.matchMedia("(prefers-color-scheme: dark)").matches
                ? "dark"
                : "light";
            }
            function applyHljsTheme() {
              const href = resolvedTheme() === "dark" ? hljsDark : hljsLight;
              let link = document.getElementById("hljs-theme");
              if (!link) {
                link = document.createElement("link");
                link.id = "hljs-theme";
                link.rel = "stylesheet";
                document.head.appendChild(link);
              }
              if (link.getAttribute("href") !== href) {
                link.setAttribute("href", href);
              }
            }
            applyHljsTheme();
            window.__starmasterApplyHljsTheme = applyHljsTheme;
          })();
        </script>`
      : raw("")
  }
  <script src="${staticSrc("theme.js", "2")}" defer></script>
  <script src="${staticSrc("mousedown-nav.js", "3")}" defer></script>
  ${
    umamiAnalyticsEnabled()
      ? html`<script
          defer
          src="${UMAMI_ORIGIN}/script.js"
          data-website-id="${UMAMI_WEBSITE_ID}"
        ></script>`
      : raw("")
  }
  ${
    opts.recordViewOnShow
      ? html`<script type="module" nonce="${nonce}">
          const send = () => {
            fetch("/api/pageview", {
              method: "POST",
              credentials: "same-origin",
              keepalive: true,
            });
          };
          if (document.prerendering) {
            document.addEventListener("prerenderingchange", send, { once: true });
          } else {
            send();
          }
        </script>`
      : raw("")
  }
</head>`;
}

/** Open `<body>` through breadcrumbs / `<main>` start (before page body). */
export function layoutOpen(opts: LayoutChromeOpts) {
  return layoutOpenFrom(resolveLayout(opts));
}

function layoutOpenFrom(p: ResolvedLayout) {
  const {
    opts,
    logoOnlyHeader,
    categoryNav,
    tabIdAttr,
    pageInstanceAttr,
    liveSseAttr,
    activeCollection,
    sidebarPersist,
    pageClass,
    nonce,
  } = p;

  return html`<body
  ${tabIdAttr}
  ${pageInstanceAttr}
  ${liveSseAttr}
>
  <a href="#main-heading" class="skip-link visually-hidden">Skip to main content</a>
  ${Header(opts.user, opts.cartCount, categoryNav, logoOnlyHeader)}

  <div class="${pageClass}">
    ${
      categoryNav && sidebarPersist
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
      ${opts.breadcrumbs?.length ? Breadcrumbs(opts.breadcrumbs) : raw("")}`;
}

/** Close `</main>` through `</html>`. */
export function layoutClose(opts: LayoutChromeOpts) {
  return layoutCloseFrom(resolveLayout(opts));
}

function layoutCloseFrom(p: ResolvedLayout) {
  const { opts, nonce, needsPersistScrollPlugin } = p;

  return html`</main>
  </div>

  ${Footer()}
  ${interestPopoverPolyfillScript(nonce)}
  ${needsPersistScrollPlugin ? persistScrollPluginSnippet(nonce) : raw("")}
  ${
    opts.highlightJs === true
      ? html`<script src="${highlightJsCdnAsset("highlight.min.js")}"></script>
        <script src="${highlightJsCdnAsset("languages/typescript.min.js")}"></script>
        <script nonce="${nonce}">
          (() => {
            const trustedHtml = window.trustedTypes?.createPolicy("hljs", {
              createHTML: (html) => html,
            });
            const setCodeHtml = (el, html) => {
              el.innerHTML = trustedHtml ? trustedHtml.createHTML(html) : html;
            };
            for (const block of document.querySelectorAll("pre code[class*='language-']")) {
              const lang = [...block.classList]
                .find((c) => c.startsWith("language-"))
                ?.slice("language-".length);
              if (!lang) continue;
              let highlighted;
              try {
                highlighted = hljs.highlight(block.textContent ?? "", {
                  language: lang,
                  ignoreIllegals: true,
                }).value;
              } catch {
                continue;
              }
              setCodeHtml(block, highlighted);
              block.classList.add("hljs");
              block.parentElement?.classList.add("hljs");
            }
            const themeMeta = document.querySelector('meta[name="color-scheme"]');
            if (themeMeta) {
              new MutationObserver(() => window.__starmasterApplyHljsTheme?.()).observe(
                themeMeta,
                { attributes: true, attributeFilter: ["content"] },
              );
            }
            window
              .matchMedia("(prefers-color-scheme: dark)")
              .addEventListener("change", () => window.__starmasterApplyHljsTheme?.());
            window.addEventListener("storage", (event) => {
              if (event.key === "starmaster_theme") window.__starmasterApplyHljsTheme?.();
            });
          })();
        </script>`
      : raw("")
  }
  <div id="toast-container"></div>
</body>
</html>`;
}

/** Full document (sync). Prefer streaming parts via `renderPage`. */
export function layout(opts: LayoutOpts) {
  const resolved = resolveLayout(opts);
  const body = typeof opts.body === "string" ? raw(opts.body) : opts.body;
  return html`${layoutHeadFrom(resolved)}${layoutOpenFrom(resolved)}${body}${layoutCloseFrom(resolved)}`;
}

/** Build streamable document chunks once (shared resolve). */
export function layoutStreamParts(opts: LayoutChromeOpts) {
  const resolved = resolveLayout(opts);
  return {
    head: layoutHeadFrom(resolved),
    open: layoutOpenFrom(resolved),
    close: layoutCloseFrom(resolved),
  };
}
