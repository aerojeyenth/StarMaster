import { html } from "hono/html";
import {
  compareHonoFragment,
  compareHonoPage,
  compareHonoSearch,
  compareNextPage,
  compareReactFragment,
  compareReactSearch,
} from "../samples";
import { archCodeSample } from "../ui";

export const architecturePanelTitle = "Same product goals, simpler shape";

export function architectureComparePanelBody() {
  return html`

            <p class="architecture-lead">
              Next.js apps often split work across RSC, client components, fetch layers, and client
              state. Here the server owns truth; the browser only patches what changed.
            </p>

            <div class="architecture-compare-grid" role="presentation">
              <article class="architecture-vs-card">
                <h3 class="architecture-vs-heading">Typical React / Next stack</h3>
                <ul class="architecture-prose architecture-prose--plain">
                  <li>Client bundle + hydration</li>
                  <li>Client router and layout trees</li>
                  <li>Global / context state for shared UI</li>
                  <li>API routes + hooks to stay in sync</li>
                </ul>
              </article>
              <article class="architecture-vs-card architecture-vs-card--accent">
                <h3 class="architecture-vs-heading">StarMaster</h3>
                <ul class="architecture-prose architecture-prose--plain">
                  <li>Full HTML per navigation (MPA)</li>
                  <li>One <code>datastar.js</code> module—no npm in the browser</li>
                  <li>Live UI via SSE element patches, not Redux</li>
                  <li>
                    Small <code>data-signals</code> for form mode, search query, tabs, and whether
                    links start on mousedown
                  </li>
                </ul>
              </article>
            </div>

            <div class="architecture-mini-diagram" aria-hidden="true">
              <div class="architecture-mini-diagram-row">
                <span class="architecture-mini-label">React path</span>
                <span class="architecture-mini-track">
                  <span>JS bundle</span>
                  <span aria-hidden="true">→</span>
                  <span>hydrate</span>
                  <span aria-hidden="true">→</span>
                  <span>fetch JSON</span>
                  <span aria-hidden="true">→</span>
                  <span>setState</span>
                </span>
              </div>
              <div class="architecture-mini-diagram-row">
                <span class="architecture-mini-label">This app</span>
                <span class="architecture-mini-track architecture-mini-track--accent">
                  <span>GET page</span>
                  <span aria-hidden="true">→</span>
                  <span>HTML</span>
                  <span aria-hidden="true">→</span>
                  <span>SSE patches</span>
                  <span aria-hidden="true">→</span>
                  <span>morph DOM</span>
                </span>
              </div>
            </div>

            <h3 class="architecture-subhead">Component → markup</h3>
            <p class="architecture-lead architecture-lead--tight">
              Same idea as a React function component: parameters in, HTML out. The Hono version runs
              on the server when the route renders; there is no client re-render loop—later updates
              arrive as HTML patches (see <strong>Live SSE</strong>).
            </p>
            <div class="architecture-code-duo" role="presentation">
              <div class="architecture-code-col">
                <p class="architecture-code-label">React (TSX)</p>
                ${archCodeSample(compareReactFragment)}
              </div>
              <div class="architecture-code-col">
                <p class="architecture-code-label">Hono / <code>hono/html</code></p>
                ${archCodeSample(compareHonoFragment)}
              </div>
            </div>

            <h3 class="architecture-subhead">Layout → full document</h3>
            <p class="architecture-lead architecture-lead--tight">
              Next’s <code>layout.tsx</code> + <code>page.tsx</code> split maps to
              <code>layout()</code> in <code>src/components/layout/document.ts</code> plus a page
              function you pass as <code>body</code>. The route handler wires request context (user,
              cart count, SSE profile) once; the page module only supplies the main content.
            </p>
            <div class="architecture-code-duo" role="presentation">
              <div class="architecture-code-col">
                <p class="architecture-code-label">Next.js (mental model)</p>
                ${archCodeSample(compareNextPage)}
              </div>
              <div class="architecture-code-col">
                <p class="architecture-code-label">StarMaster route</p>
                ${archCodeSample(compareHonoPage)}
              </div>
            </div>

            <h3 class="architecture-subhead">Debounced search → no hooks</h3>
            <p class="architecture-lead architecture-lead--tight">
              In React you usually mirror the input in <code>useState</code>, debounce with
              <code>useEffect</code>, fetch JSON, then render a results list from client state. Here
              the markup is static: <code>data-bind:q</code> holds the query, debounced
              <code>@get</code> asks the server for an HTML snippet, and Datastar patches the
              dropdown—same UX, no effect cleanup or loading flags in TSX.
            </p>
            <div class="architecture-code-duo" role="presentation">
              <div class="architecture-code-col">
                <p class="architecture-code-label">React (client component)</p>
                ${archCodeSample(compareReactSearch)}
              </div>
              <div class="architecture-code-col">
                <p class="architecture-code-label">Hono + Datastar</p>
                ${archCodeSample(compareHonoSearch)}
              </div>
            </div>

            <p class="architecture-footnote">
              You still get interactive cart, auth, and search—it is just hypermedia-first:
              endpoints return HTML fragments or SSE events Datastar already understands.
              <a href="https://data-star.dev/guide" target="_blank" rel="noreferrer"
                >Datastar guide</a
              >.
            </p>
          
  `;
}
