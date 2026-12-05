import { html, raw } from "hono/html";

export const architecturePanelTitle = "Backend-driven UI in HTML attributes";

export function architectureDatastarPanelBody() {
  return html`

            <p class="architecture-lead">
              Datastar extends HTML with <code>data-*</code> attributes—like Alpine for the
              client, like htmx for the server. StarMaster uses it for everything dynamic; there is
              no React tree to reconcile.
            </p>

            <dl class="architecture-stack-dl">
              <div class="architecture-stack-row">
                <dt>Actions</dt>
                <dd>
                  <code>data-on:click="@get('/api/…')"</code> and
                  <code>@post(…, { contentType: 'form' })</code> call the server. Search debounces
                  input and patches the dropdown; auth forms post without a full-page reload. One
                  <code>data-on:mousedown__window</code> on the document starts same-origin link
                  loads when <code>$fast_nav</code> is on.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>Signals</dt>
                <dd>
                  Tiny client state only where the server does not own it: login vs signup mode,
                  <code>$tabId</code>, search <code>$q</code>, and <code>$fast_nav</code> for
                  mousedown vs click navigation. Cart counts and line items come from the server,
                  not a client store. The footer control writes <code>starmaster_nav</code> in
                  <code>localStorage</code>; missing means mousedown.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>Patch elements</dt>
                <dd>
                  Responses with <code>text/html</code> morph into the DOM by element
                  <code>id</code>. SSE sends <code>datastar-patch-elements</code> events with the
                  same HTML strings—cart badge, cart lines, auth errors, search results.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>Morph / replace</dt>
                <dd>
                  Default morph updates text and attributes in place (keeps focus). Cart badge uses
                  <code>mode: replace</code> so count changes replay a CSS pulse animation.
                </dd>
              </div>
            </dl>

            <div class="architecture-hero-diagram architecture-hero-diagram--inset" aria-hidden="true">
              <div class="architecture-hero-diagram-track">
                <span class="architecture-hero-diagram-node">data-on / data-bind</span>
                <span class="architecture-hero-diagram-arrow" aria-hidden="true">→</span>
                <span class="architecture-hero-diagram-node architecture-hero-diagram-node--accent"
                  >Hono handler</span
                >
                <span class="architecture-hero-diagram-arrow" aria-hidden="true">→</span>
                <span class="architecture-hero-diagram-node">HTML or SSE</span>
                <span class="architecture-hero-diagram-arrow" aria-hidden="true">→</span>
                <span class="architecture-hero-diagram-node">morph #id</span>
              </div>
            </div>

            <h3 class="architecture-subhead">Morph vs React virtual DOM</h3>
            <p class="architecture-lead architecture-lead--tight">
              React reconciles a client-side virtual tree on every render. Datastar receives HTML
              from the server and morphs the <em>existing</em> DOM—no component tree, no diff in your
              app code.
            </p>

            <div class="architecture-compare-grid" role="presentation">
              <article class="architecture-vs-card">
                <h3 class="architecture-vs-heading">React (VDOM)</h3>
                <ul class="architecture-prose architecture-prose--plain">
                  <li>
                    <code>setState</code> / props change → function runs again → new VDOM snapshot
                  </li>
                  <li>Reconciler diffs old vs new tree → DOM updates</li>
                  <li>You choose boundaries (<code>memo</code>, keys) to limit work</li>
                  <li>Server and client often disagree unless you duplicate logic or ship JSON</li>
                </ul>
              </article>
              <article class="architecture-vs-card architecture-vs-card--accent">
                <h3 class="architecture-vs-heading">Datastar (morph)</h3>
                <ul class="architecture-prose architecture-prose--plain">
                  <li>Server returns a fragment with stable <code>id</code>s (or SSE patches one)</li>
                  <li>Morph aligns incoming nodes with what is already in the document</li>
                  <li>Focus, scroll, and most inputs survive when the patch is narrow</li>
                  <li>
                    <code>mode: replace</code> swaps the outer node when you need a fresh mount (e.g.
                    cart badge pulse, search dropdown)
                  </li>
                </ul>
              </article>
            </div>

            <div class="architecture-mini-diagram" aria-hidden="true">
              <div class="architecture-mini-diagram-row">
                <span class="architecture-mini-label">React</span>
                <span class="architecture-mini-track">
                  <span>state</span>
                  <span aria-hidden="true">→</span>
                  <span>render()</span>
                  <span aria-hidden="true">→</span>
                  <span>VDOM diff</span>
                  <span aria-hidden="true">→</span>
                  <span>commit DOM</span>
                </span>
              </div>
              <div class="architecture-mini-diagram-row">
                <span class="architecture-mini-label">Datastar</span>
                <span class="architecture-mini-track architecture-mini-track--accent">
                  <span>server HTML</span>
                  <span aria-hidden="true">→</span>
                  <span>match #id</span>
                  <span aria-hidden="true">→</span>
                  <span>morph in place</span>
                </span>
              </div>
            </div>

            <p class="architecture-footnote">
              StarMaster keeps patch targets small and stable—<code>#cart-badge</code>,
              <code>#search-dropdown-results</code>, cart and auth form regions—so morph work stays
              O(fragment), not O(page). Full navigations still replace the document the normal MPA way.
            </p>
          
  `;
}
