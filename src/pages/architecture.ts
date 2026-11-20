import { html } from "hono/html";

export function ArchitecturePage() {
  return html`
    <article class="architecture-page">
      <div class="page-heading">
        <h1 id="main-heading" tabindex="-1">Architecture</h1>
      </div>

      <p class="architecture-lede">
        StarMaster is a multi-page catalog and cart demo inspired by NextFaster.
        Pages are server-rendered HTML; interactive bits use Datastar over SSE
        instead of a client SPA.
      </p>

      <section class="architecture-section" aria-labelledby="stack-heading">
        <h2 id="stack-heading">Stack</h2>
        <ul>
          <li><strong>Hono</strong> + <code>hono/html</code> for routes and SSR templates</li>
          <li><strong>Bun</strong> runtime with <code>bun:sqlite</code>, image resize, and password hashing</li>
          <li><strong>Datastar</strong> for SSE element patches and small client signals</li>
          <li><strong>SQLite</strong> (WAL) for catalog, carts, sessions, and orders</li>
        </ul>
      </section>

      <section class="architecture-section" aria-labelledby="request-heading">
        <h2 id="request-heading">Request flow</h2>
        <ol>
          <li>
            <code>src/index.ts</code> mounts security middleware (CSP nonce, CSRF,
            body limits, compression), then auth, then static assets, API, and pages.
          </li>
          <li>
            HTML routes in <code>src/routes/pages.ts</code> mint or reuse a
            <code>tab_id</code> cookie, load catalog data, and wrap content in
            <code>layout()</code>.
          </li>
          <li>
            JSON/HTML partial and SSE endpoints live in <code>src/routes/api.ts</code>
            (search, cart mutations, auth, image serving, health).
          </li>
        </ol>
      </section>

      <section class="architecture-section" aria-labelledby="auth-heading">
        <h2 id="auth-heading">Auth and carts</h2>
        <ul>
          <li>
            Registered users get an HTTP-only session cookie. Guests are keyed by
            browser <code>tab_id</code> (cookie + Datastar <code>$tabId</code> signal).
          </li>
          <li>
            Guest cart rows are created lazily on first add-to-cart, not on every
            page view.
          </li>
          <li>
            Login can promote or merge a guest cart into the registered user.
          </li>
          <li>
            Every page opens one cart SSE stream for live badge updates; cart
            mutations also push UI fragments over that stream (including the
            product-page add confirmation) and return <code>204</code> with no body.
            The order page also receives full cart patches on the same connection.
          </li>
          <li>
            <code>authMiddleware</code> resolves <code>tabId</code> into request
            context (cookie, then Datastar signals); cart routes read
            <code>c.get("user")</code> / <code>c.get("tabId")</code> only.
          </li>
        </ul>
      </section>

      <section class="architecture-section" aria-labelledby="data-heading">
        <h2 id="data-heading">Data and media</h2>
        <ul>
          <li>
            Taxonomy: collections → categories → subcollections → subcategories →
            products, queried via <code>src/db/queries.ts</code>.
          </li>
          <li>
            <code>bun run seed</code> imports NextFaster dump SQL (local path or
            downloaded zip). Pages use the dump's public image URLs unless
            <code>SEED_MIRROR_IMAGES</code> downloads originals under <code>data/</code>.
          </li>
          <li>
            <code>/img/:key</code> serves on-demand WebP variants via Bun's image
            pipeline with disk cache.
          </li>
        </ul>
      </section>

      <section class="architecture-section" aria-labelledby="sse-nav-heading">
        <h2 id="sse-nav-heading">SSE route morph (soft navigation)</h2>
        <ul>
          <li>
            One long-lived <code>GET /api/sse/cart</code> subscribes to
            <code>badge</code> and <code>route</code> by default;
            <code>order-cart</code> is enabled only on <code>/order</code> (via navigate
            or <code>GET /api/sse/order-cart/subscribe</code>).
            Cart SSE <code>data-init</code> is pinned on
            <code>#starmaster-sse-lifecycle</code> (outside the morph target).
            Route morph patches <code>#starmaster-app</code> only—not
            <code>&lt;head&gt;</code>—so Trusted Types do not block script
            <code>src</code> updates during morph.
          </li>
          <li>
            The inline layout bootstrap intercepts same-origin link clicks, calls
            <code>GET /api/navigate?path=…</code> (returns <code>204</code>), and the
            server pushes the rendered page shell over the open connection’s
            <code>route</code> channel.
          </li>
          <li>
            Shared rendering lives in <code>src/lib/render-page.ts</code> (used by both
            HTML routes and navigate).
          </li>
        </ul>
        <p class="muted">Manual QA: DevTools Network should show a single pending
          <code>/api/sse/cart</code> after several in-app link clicks.</p>
      </section>

      <section class="architecture-section" aria-labelledby="layout-heading">
        <h2 id="layout-heading">UI composition</h2>
        <ul>
          <li>
            Shared chrome: header (search, auth popover, cart), optional sidebar
            taxonomy, fixed footer, skip link to <code>#main-heading</code>.
          </li>
          <li>
            Page modules under <code>src/pages/</code>; reusable fragments under
            <code>src/components/</code>.
          </li>
          <li>
            Theme preference is stored in <code>localStorage</code> and applied
            early via a small inline script + <code>/theme.js</code>.
          </li>
        </ul>
      </section>

      <p class="architecture-footnote muted">
        Source:
        <a href="https://github.com/aerojeyenth/StarMaster" target="_blank" rel="noreferrer"
          >github.com/aerojeyenth/StarMaster</a
        >
        · inspired by
        <a href="https://github.com/ethanniser/NextFaster" target="_blank" rel="noreferrer"
          >NextFaster</a
        >.
      </p>
    </article>
  `;
}
