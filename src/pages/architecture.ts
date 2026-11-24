import { html } from "hono/html";

const toc = [
  { id: "stack-heading", label: "Stack" },
  { id: "request-heading", label: "Request flow" },
  { id: "realtime-heading", label: "Live updates" },
  { id: "auth-heading", label: "Auth & carts" },
  { id: "data-heading", label: "Data & media" },
  { id: "delivery-heading", label: "Delivery & security" },
  { id: "layout-heading", label: "UI composition" },
] as const;

export function ArchitecturePage() {
  return html`
    <div class="architecture-page">
      <header class="architecture-hero">
        <div class="architecture-hero-copy">
          <p class="architecture-eyebrow">System design</p>
          <h1 id="main-heading" tabindex="-1">Architecture</h1>
          <p class="architecture-hero-lede">
            StarMaster is a multi-page catalog and cart demo inspired by NextFaster. The server
            renders HTML; Datastar keeps the cart and auth forms in sync over SSE—no client SPA
            framework.
          </p>
          <ul class="architecture-tags" aria-label="Core technologies">
            <li class="architecture-tag">Hono</li>
            <li class="architecture-tag">Bun</li>
            <li class="architecture-tag">Datastar</li>
            <li class="architecture-tag">SQLite (WAL)</li>
          </ul>
        </div>
        <div class="architecture-hero-diagram" aria-hidden="true">
          <div class="architecture-hero-diagram-track">
            <span class="architecture-hero-diagram-node">HTTP</span>
            <span class="architecture-hero-diagram-arrow" aria-hidden="true">→</span>
            <span class="architecture-hero-diagram-node architecture-hero-diagram-node--accent"
              >SSR + API</span
            >
            <span class="architecture-hero-diagram-arrow" aria-hidden="true">→</span>
            <span class="architecture-hero-diagram-node">SSE patches</span>
            <span class="architecture-hero-diagram-arrow" aria-hidden="true">→</span>
            <span class="architecture-hero-diagram-node">Browser</span>
          </div>
        </div>
      </header>

      <div class="architecture-layout">
        <nav class="architecture-toc" aria-labelledby="architecture-toc-heading">
          <h2 id="architecture-toc-heading" class="architecture-toc-title">On this page</h2>
          <ol class="architecture-toc-list">
            ${toc.map(
              (item) => html`
                <li>
                  <a href="#${item.id}" class="architecture-toc-link">${item.label}</a>
                </li>
              `,
            )}
          </ol>
        </nav>

        <div class="architecture-main">
          <section class="architecture-panel" aria-labelledby="stack-heading">
            <header class="architecture-panel-head">
              <p class="architecture-panel-kicker">Foundation</p>
              <h2 id="stack-heading">Stack</h2>
            </header>
            <dl class="architecture-stack-dl">
              <div class="architecture-stack-row">
                <dt>Hono</dt>
                <dd>
                  Routes and SSR with <code>hono/html</code> templates; JSON, HTML partials, and
                  SSE under <code>/api/*</code>.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>Bun</dt>
                <dd>
                  Runtime with <code>bun:sqlite</code>, on-demand WebP resize, password hashing, and
                  optional Brotli/Zstd/Gzip for HTML.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>Datastar</dt>
                <dd>
                  SSE <code>datastar-patch-elements</code> and small signals for cart badge, cart
                  page lines, and auth form errors.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>SQLite (WAL)</dt>
                <dd>Catalog taxonomy, sessions, guest and user carts, mock checkout orders.</dd>
              </div>
            </dl>
          </section>

          <section
            class="architecture-panel architecture-panel--flow"
            aria-labelledby="request-heading"
          >
            <header class="architecture-panel-head">
              <p class="architecture-panel-kicker">Boot to response</p>
              <h2 id="request-heading">Request flow</h2>
            </header>
            <ol class="architecture-flow">
              <li class="architecture-flow-step">
                <p>
                  <code>src/index.ts</code> applies document security headers (CSP nonce, CSRF,
                  body limits), compression, auth, then static assets, API, and page routes.
                </p>
              </li>
              <li class="architecture-flow-step">
                <p>
                  Cacheable bytes (<code>/styles.css</code>, bundled JS/SVG, <code>/img/*</code>)
                  skip heavy CSP and use build-time <code>.br</code> / <code>.gz</code> sidecars when
                  present.
                </p>
              </li>
              <li class="architecture-flow-step">
                <p>
                  HTML in <code>src/routes/pages.ts</code> mints or reuses a <code>tab_id</code>
                  cookie, loads catalog snapshots, and wraps the page in <code>layout()</code> with
                  <code>Cache-Control: private, no-cache</code>.
                </p>
              </li>
              <li class="architecture-flow-step">
                <p>
                  Mutations and streams live in <code>src/routes/api.ts</code>—search fragments,
                  cart changes, auth, image variants, health, and <code>/healthz/perf</code>.
                </p>
              </li>
            </ol>
          </section>

          <section
            class="architecture-panel architecture-panel--wide"
            aria-labelledby="realtime-heading"
          >
            <header class="architecture-panel-head">
              <p class="architecture-panel-kicker">Realtime</p>
              <h2 id="realtime-heading">Live updates</h2>
            </header>
            <ul class="architecture-prose">
              <li>
                Catalog pages open one live SSE stream via <code>page-instance.js</code>
                (<code>@get('/live?topics=…')</code> after minting <code>pageInstanceId</code>).
              </li>
              <li>
                Pages declare a <code>liveProfile</code>: catalog pages subscribe to
                <code>cart.badge</code>; <code>/order</code> adds <code>cart.lines</code>;
                <code>/order-history</code> adds <code>orders.history</code> on the same connection.
              </li>
              <li>
                Cart badge, cart lines, and order history patches fan out on <code>/live</code>
                (cart mutations return <code>204</code>). Checkout runs
                <code>publishOrderPlacedUpdate</code> (badge always; cart lines and history only when
                subscribed). Add-to-cart success on the product page is request-local one-shot SSE on
                <code>POST /api/cart/add</code> so other tabs do not show the toast.
              </li>
              <li>
                Fan-out is keyed by registered <code>${"user:${id}"}</code> or guest
                <code>${"tab:${tabId}"}</code> so multiple tabs stay in sync for shared cart state.
              </li>
              <li>
                Search dropdown patches use <code>${"page:${pageInstanceId}"}</code> — a per-browsing-context
                Datastar signal minted client-side in <code>page-instance.js</code> (and reminted on
                <code>pageshow</code> when not restored from bfcache, so Chrome “Duplicate tab” does not
                share search results). Cart still uses the shared <code>tab_id</code> cookie /
                <code>user:</code> stream.
              </li>
              <li>
                Long-lived <code>/live</code> is opened from <code>page-instance.js</code> (not
                <code>data-init</code> on <code>&lt;body&gt;</code>) so the stream always carries the
                current <code>pageInstanceId</code>.
              </li>
              <li>
                <a href="/analytics"><code>/analytics</code></a> opens a second SSE channel,
                <code>/analytics/stream</code>, that broadcasts the same ops metrics to every
                viewer (Datastar signals plus element patches for charts)—separate from per-user cart
                streams.
              </li>
            </ul>
          </section>

          <div class="architecture-bento">
            <section class="architecture-panel" aria-labelledby="auth-heading">
              <header class="architecture-panel-head">
                <p class="architecture-panel-kicker">Identity</p>
                <h2 id="auth-heading">Auth & carts</h2>
              </header>
              <ul class="architecture-prose">
                <li>
                  Sessions use an HTTP-only cookie; tokens are hashed in SQLite. Guests are keyed by
                  browser <code>tab_id</code> (cookie + Datastar <code>$tabId</code> signal).
                </li>
                <li>
                  Guest cart rows are created on first add-to-cart, not on every page view. Login
                  can merge a guest cart into the registered account.
                </li>
                <li>
                  <code>authMiddleware</code> resolves <code>tabId</code> from cookie then signals;
                  cart handlers read <code>c.get("user")</code> and <code>c.get("tabId")</code> only.
                </li>
                <li>
                  Checkout creates mock POs; <code>/order-history</code> lists past orders grouped by
                  checkout with collapsible line-item detail.
                </li>
              </ul>
            </section>

            <section class="architecture-panel" aria-labelledby="data-heading">
              <header class="architecture-panel-head">
                <p class="architecture-panel-kicker">Catalog</p>
                <h2 id="data-heading">Data & media</h2>
              </header>
              <ul class="architecture-prose">
                <li>
                  Taxonomy: collections → categories → subcollections → subcategories → products,
                  with in-memory catalog snapshots warmed at boot (<code>catalog-cache.ts</code>).
                </li>
                <li>
                  <code>bun run seed</code> imports the NextFaster SQL dump (local path or zip).
                  Optional <code>SEED_MIRROR_IMAGES</code> stores originals under <code>data/</code>.
                </li>
                <li>
                  <code>/img/:key</code> serves resized WebP with a disk cache; optional CDN base
                  URL for production.
                </li>
                <li>
                  A background worker runs passive WAL checkpoints so commits on the main connection
                  avoid long autocheckpoint stalls.
                </li>
              </ul>
            </section>

            <section class="architecture-panel" aria-labelledby="delivery-heading">
              <header class="architecture-panel-head">
                <p class="architecture-panel-kicker">Edge</p>
                <h2 id="delivery-heading">Delivery & security</h2>
              </header>
              <ul class="architecture-prose">
                <li>
                  CSP allows inline styles for theme bootstrapping, nonces on scripts, Trusted Types
                  for Datastar, and tight <code>img-src</code> for catalog blobs.
                </li>
                <li>
                  HTML gets <code>Server-Timing</code> and rolling histograms via
                  <code>src/lib/perf.ts</code>; slow paths log when they exceed
                  <code>PERF_SLOW_MS</code>.
                </li>
                <li>
                  Styles are minified once and served with ETag revalidation; immutable cache headers
                  on versioned JS.
                </li>
                <li>
                  SSE handlers disable Bun per-request idle timeout; the server default
                  (<code>HTTP_IDLE_TIMEOUT_SECONDS</code>) applies to ordinary HTTP.
                </li>
              </ul>
            </section>

            <section class="architecture-panel" aria-labelledby="layout-heading">
              <header class="architecture-panel-head">
                <p class="architecture-panel-kicker">Chrome</p>
                <h2 id="layout-heading">UI composition</h2>
              </header>
              <ul class="architecture-prose">
                <li>
                  Shared chrome: sticky header (search, auth popover, cart), collapsible taxonomy
                  sidebar, footer links, skip link to <code>#main-heading</code>.
                </li>
                <li>
                  Page modules in <code>src/pages/</code>; reusable fragments in
                  <code>src/components/</code> (cart lines, order history disclosures, catalog
                  tiles).
                </li>
                <li>
                  Theme preference lives in <code>localStorage</code> with an inline boot script and
                  <code>/theme.js</code>; <code>color-scheme</code> meta tracks system vs explicit
                  dark.
                </li>
                <li>
                  Scrollable chrome can use <code>data-persist-scroll</code> (Datastar plugin in
                  <code>/datastar-persist-scroll.js</code>) plus sync head/inline restore helpers in
                  <code>src/lib/persist-scroll.ts</code> (anti-flash CSS is injected by the head
                  boot—no stylesheet edits) so position survives full page navigations without a
                  flash.
                </li>
                <li>
                  Layout uses design tokens in <code>public/styles.css</code>—spacing, surfaces,
                  icon masks, and breakpoints at 768px / 640px for drawer navigation.
                </li>
              </ul>
            </section>
          </div>
        </div>
      </div>

      <footer class="architecture-credits">
        <p>
          Source:
          <a href="https://github.com/aerojeyenth/StarMaster" target="_blank" rel="noreferrer"
            >github.com/aerojeyenth/StarMaster</a
          >
          · data from
          <a href="https://github.com/ethanniser/NextFaster" target="_blank" rel="noreferrer"
            >NextFaster</a
          >.
        </p>
      </footer>
    </div>
  `;
}
