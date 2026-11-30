import { html, raw } from "hono/html";

export const architecturePanelTitle = "SSR-first backend";

export function architectureServerPanelBody() {
  return html`

            <p class="architecture-lead">
              Hono + <code>hono/html</code> render pages and fragments. Bun runs the app and SQLite
              (WAL) holds catalog, sessions, and carts. Nothing here requires a Node SSR pipeline or
              a separate API-only SPA.
            </p>

            <dl class="architecture-stack-dl">
              <div class="architecture-stack-row">
                <dt>Pages</dt>
                <dd>
                  Routes in <code>src/routes/pages.ts</code> call <code>renderPage</code>; each
                  <code>src/pages/&lt;route&gt;/</code> folder exposes a loader, meta, and page view.
                  Shared pieces (cart line, header, sidebar) are plain functions—not components with
                  lifecycle.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>API</dt>
                <dd>
                  <code>src/routes/api/</code> serves search HTML, cart/auth/order/wishlist actions,
                  on-demand images, and health. Datastar requests get HTTP <code>200</code> with patch
                  bodies so morph always runs.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>Auth & cart</dt>
                <dd>
                  HTTP-only session cookie; guests keyed by <code>tab_id</code>. Cart rows merge on
                  login. Registered users get a Kanban wishlist (<code>/wishlist</code>,
                  <code>wishlist-board.js</code>). Checkout writes mock orders; history pages SSR the
                  first page, then SSE can append after checkout.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>Images</dt>
                <dd>
                  Product photos are fixed WebP sizes served from the image CDN in production
                  (<code>IMAGE_CDN_BASE_URL</code>). Local dev can use the same URLs or fall back to
                  <code>/img/:key?w=…</code> on the app origin.
                </dd>
              </div>
            </dl>

            <p class="architecture-footnote">
              Static JS/CSS (including <code>datastar.js</code>) can be served from a static CDN
              origin; HTML stays on the app so cookies, CSRF, and SSE remain same-site.
            </p>
          
  `;
}
