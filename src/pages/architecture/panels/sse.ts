import { html, raw } from "hono/html";

export const architecturePanelTitle = "Optional live sync (Server-Sent Events)";

export function architectureSsePanelBody() {
  return html`

            <p class="architecture-lead">
              Long-lived <code>GET /live</code> is <strong>optional</strong>. Layout defaults to
              <code>liveSubscribe: true</code> so header chrome (cart badge + search) stays live;
              only pages without that chrome turn it off (catalog seeding / logo-only header). Most
              interactions also work without it: SSR on navigation, HTML morph on
              <code>@get</code>/<code>@post</code>, or <strong>one-shot</strong> SSE on the same
              request (auth errors; add-to-cart toast falls back here when the page
              <code>/live</code> track is not ready).
            </p>

            <h3 class="architecture-subhead">Why use it at all?</h3>
            <p class="architecture-lead architecture-lead--tight">
              The cart count appears in the header on every catalog page; the cart page shows line
              items; you may have the same account open in several tabs. Without live SSE, each view
              is only correct until the next full page load. <code>/live</code> keeps those copies in
              sync when one place changes the shared cart—no client store, no polling hook.
            </p>

            <ul class="architecture-prose">
              <li>
                <strong>When you need it</strong> — Shared state rendered in multiple DOM locations
                or browser tabs at the same time (badge + cart page + another tab on a product).
              </li>
              <li>
                <strong>When you do not</strong> — Pages without interactive header chrome
                (<code>liveSubscribe: false</code> on seeding), or rare POST fallbacks when
                long-lived <code>/live</code> is unavailable (auth errors, add-to-cart before the
                socket is up).
              </li>
              <li>
                <strong>Topics</strong> — <code>liveProfile</code> picks <code>/live?topics=…</code>:
                <code>cart.badge</code> everywhere; <code>cart.lines</code> on <code>/order</code>;
                <code>orders.history</code> on order history; <code>cart.feedback</code> on product
                pages; <code>wishlist.board</code> on <code>/wishlist</code>;
                <code>wishlist.feedback</code> on product pages. Search, add-to-cart, and wishlist
                product toggles use <code>${"page:${pageInstanceId}"}</code> so only that
                document’s UI updates—not other tabs.
              </li>
            </ul>

            <h3 class="architecture-subhead">Plain web APIs</h3>
            <p class="architecture-lead architecture-lead--tight">
              No socket library on the client. Datastar opens the stream with
              <code>data-init</code> and <code>@get</code> once the runtime has
              scanned the DOM; the
              server uses standard <code>text/event-stream</code> (Hono <code>streamSSE</code>). Each
              event is a <code>datastar-patch-elements</code> line of HTML—Datastar morphs it like a
              normal patch response. The app holds an in-memory map of open streams keyed by
              <code>${"user:{id}"}</code> or <code>${"tab:{tabId}"}</code> and pushes fragments after
              writes.
            </p>

            <div class="architecture-mini-diagram" aria-hidden="true">
              <div class="architecture-mini-diagram-row">
                <span class="architecture-mini-label">Tab A cart</span>
                <span class="architecture-mini-track architecture-mini-track--accent">
                  <span>POST /api/cart</span>
                  <span aria-hidden="true">→</span>
                  <span>liveBus</span>
                  <span aria-hidden="true">→</span>
                  <span>SSE</span>
                  <span aria-hidden="true">→</span>
                  <span>Tab B badge</span>
                </span>
              </div>
            </div>

            <ul class="architecture-prose">
              <li>
                <strong>Mutations</strong> — Cart quantity changes return <code>204</code> and ride
                <code>/live</code>. Checkout publishes the cleared badge, the “Order placed” toast,
                and a <code>replace</code> of <code>#order-cart-region</code> on
                <code>cart.badge</code>, so every open tab for that account updates together. Order
                pages also receive that region replace on <code>cart.lines</code>. The POST still
                returns <code>200</code> SSE for the tab that submitted, because Datastar ignores any
                other status and iOS often does not paint patches that arrive only on the long-lived
                stream.
              </li>
              <li>
                <strong>Page-local patches</strong> — Product add-to-cart success rides
                <code>cart.feedback</code> on the open <code>/live</code> socket keyed by page
                instance; one-shot POST SSE is the fallback if nothing is subscribed yet.
              </li>
              <li>
                <strong>Analytics</strong> — Separate <code>/analytics/stream</code> for dashboard
                viewers; same SSE + patch pattern, not the cart bus.
              </li>
            </ul>

            <p class="architecture-footnote">
              SSR still renders the first paint (badge count, cart lines). The
              <code>/live</code> socket opens from <code>data-init</code> on
              <code>&lt;body&gt;</code>. One-shot POST SSE covers mutations until that connect.
              Live SSE only bridges the gap between navigations and tabs.
            </p>
          
  `;
}
