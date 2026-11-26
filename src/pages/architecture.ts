import { html, raw } from "hono/html";
import { staticSrc } from "../lib/cdn";

const tabs = [
  { id: "compare", label: "vs React" },
  { id: "datastar", label: "Datastar" },
  { id: "sse", label: "Live SSE" },
  { id: "server", label: "Server" },
] as const;

type TabId = (typeof tabs)[number]["id"];

function archCodeSample(source: string, language = "typescript") {
  const escaped = source.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return html`<pre class="architecture-code" tabindex="0"><code class="language-${language}">${raw(escaped)}</code></pre>`;
}

const compareHonoFragment = `import { html } from "hono/html";

export function CartBadge(count: number) {
  if (count <= 0) {
    return html\`<span id="cart-badge" class="cart-badge" hidden></span>\`;
  }
  return html\`<span id="cart-badge" class="cart-badge">\${count}</span>\`;
}`;

const compareReactFragment = `export function CartBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span id="cart-badge" className="cart-badge">
      {count}
    </span>
  );
}`;

const compareHonoPage = `// src/routes/pages.ts
pages.get("/product/:slug", (c) => {
  const product = lookupProduct(c.req.param("slug"));
  return c.html(
    layout({
      ...pageContext(c),
      title: product.name,
      body: ProductPage(product),
    }),
  );
});`;

const compareNextPage = `// app/layout.tsx wraps every page
export default function RootLayout({ children }) {
  return <html><body><Header />{children}</body></html>;
}

// app/product/[slug]/page.tsx
export default async function Page({ params }) {
  const product = await getProduct(params.slug);
  return <ProductView product={product} />;
}`;

const compareReactSearch = `"use client";

import { useEffect, useState } from "react";

export function SearchBox() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ProductHit[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setResults([]);
      return;
    }
    setLoading(true);
    const timer = setTimeout(() => {
      fetch(\`/api/search?q=\${encodeURIComponent(term)}\`)
        .then((r) => r.json())
        .then(setResults)
        .finally(() => setLoading(false));
    }, 150);
    return () => clearTimeout(timer);
  }, [q]);

  return (
  ...
    <input value={q} onChange={(e) => setQ(e.target.value)} />
    {loading ? <p>Searching…</p> : <SearchResults items={results} />}
  ...
  );
}`;

const compareHonoSearch = `// src/components/layout/search-box.ts
export function SearchBox() {
  return html\`
    <input
      id="site-search"
      type="search"
      data-bind:q
      data-on:input__debounce.150ms="@get('/api/search')"
    />
    <div id="search-dropdown-results"></div>
  \`;
}

// GET /api/search → HTML list items; Datastar morphs into #search-dropdown-results
// (no useState, no useEffect, no client fetch + setState loop)`;

function archTabBtn(id: TabId, label: string) {
  return html`
    <button
      type="button"
      role="tab"
      class="architecture-tab-btn"
      id="arch-tab-${id}"
      aria-controls="arch-panel-${id}"
      ${raw(`data-on:click="$_archTab = '${id}'"`)}
      ${raw(`data-attr:aria-selected="$_archTab === '${id}' ? 'true' : 'false'"`)}
      ${raw(`data-attr:tabindex="$_archTab === '${id}' ? '0' : '-1'"`)}
    >
      ${label}
    </button>
  `;
}

function archPanel(id: TabId, title: string, body: ReturnType<typeof html>) {
  return html`
    <section
      role="tabpanel"
      class="architecture-tab-panel"
      id="arch-panel-${id}"
      aria-labelledby="arch-tab-${id}"
      ${raw(`data-show="$_archTab === '${id}'"`)}
      ${raw(id === "compare" ? "" : 'style="display: none"')}
    >
      <h2 class="architecture-tab-title">${title}</h2>
      ${body}
    </section>
  `;
}

export function ArchitecturePage() {
  return html`
    <div class="architecture-page" ${raw(`data-signals:_arch-tab="'compare'"`)}>
      <header class="architecture-hero">
        <div class="architecture-hero-copy">
          <p class="architecture-eyebrow">For React developers</p>
          <h1 id="main-heading" tabindex="-1">Architecture</h1>
          <p class="architecture-hero-lede">
            StarMaster is a multi-page catalog demo (NextFaster data). Each click is a real document
            from the server—no client router, no global store. Datastar is the only runtime script:
            it morphs HTML from the server and keeps one SSE channel open for live cart and search
            updates.
          </p>
          <ul class="architecture-tags" aria-label="Core technologies">
            <li class="architecture-tag">Hono SSR</li>
            <li class="architecture-tag">Datastar</li>
            <li class="architecture-tag">SSE</li>
            <li class="architecture-tag">No SPA</li>
          </ul>
        </div>
        <div class="architecture-hero-diagram" aria-hidden="true">
          <div class="architecture-hero-diagram-track">
            <span class="architecture-hero-diagram-node">Navigate</span>
            <span class="architecture-hero-diagram-arrow" aria-hidden="true">→</span>
            <span class="architecture-hero-diagram-node architecture-hero-diagram-node--accent"
              >HTML doc</span
            >
            <span class="architecture-hero-diagram-arrow" aria-hidden="true">→</span>
            <span class="architecture-hero-diagram-node">Datastar</span>
            <span class="architecture-hero-diagram-arrow" aria-hidden="true">→</span>
            <span class="architecture-hero-diagram-node">Morph patches</span>
          </div>
        </div>
      </header>

      <section class="architecture-meme" aria-labelledby="architecture-meme-heading">
        <div class="architecture-meme-intro">
          <p class="architecture-meme-kicker">Same catalog. Different coping mechanisms.</p>
          <h2 id="architecture-meme-heading" class="architecture-meme-title">
            <a href="https://next-faster.vercel.app/" target="_blank" rel="noreferrer"
              >NextFaster</a
            >
            had to optimize for a million products. This one just… didn&rsquo;t.
          </h2>
          <p class="architecture-meme-lede">
            The React demo at
            <a href="https://next-faster.vercel.app/" target="_blank" rel="noreferrer"
              >next-faster.vercel.app</a
            >
            earns its speed with SSR, ISR, prefetch ladders, and a support group of hooks. StarMaster
            serves the same shelves with HTML and one runtime script. Pick your fighter.
          </p>
        </div>

        <div class="architecture-meme-arena">
          <article class="architecture-meme-side architecture-meme-side--chaos">
            <header class="architecture-meme-side-head">
              <a
                class="architecture-meme-label architecture-meme-label--pain"
                href="https://next-faster.vercel.app/"
                target="_blank"
                rel="noreferrer"
                >NextFaster brain</a
              >
              <p class="architecture-meme-caption">
                &ldquo;We need another caching tier.&rdquo;
              </p>
            </header>
            <ul class="architecture-meme-tag-cloud" aria-label="React and Next.js concepts">
              <li class="architecture-meme-chip architecture-meme-chip--directive">"use client"</li>
              <li class="architecture-meme-chip architecture-meme-chip--directive">"use server"</li>
              <li class="architecture-meme-chip">useState</li>
              <li class="architecture-meme-chip">useEffect</li>
              <li class="architecture-meme-chip">useMemo</li>
              <li class="architecture-meme-chip">useCallback</li>
              <li class="architecture-meme-chip">use()</li>
              <li class="architecture-meme-chip">useTransition</li>
              <li class="architecture-meme-chip">useDeferredValue</li>
              <li class="architecture-meme-chip architecture-meme-chip--infra">SSR</li>
              <li class="architecture-meme-chip architecture-meme-chip--infra">ISR</li>
              <li class="architecture-meme-chip architecture-meme-chip--infra">PPR</li>
              <li class="architecture-meme-chip architecture-meme-chip--infra">prefetch</li>
              <li class="architecture-meme-chip architecture-meme-chip--infra">unstable_cache</li>
              <li class="architecture-meme-chip architecture-meme-chip--infra">loading.tsx</li>
              <li class="architecture-meme-chip architecture-meme-chip--infra">hydration</li>
              <li class="architecture-meme-chip architecture-meme-chip--infra">optimistic UI</li>
              <li class="architecture-meme-chip">useOptimistic</li>
            </ul>
            <p class="architecture-meme-footnote architecture-meme-footnote--chaos">
              Respect. Also: my back hurts just reading this.
            </p>
          </article>

          <div class="architecture-meme-vs" aria-hidden="true">
            <span class="architecture-meme-vs-ring">vs</span>
          </div>

          <article class="architecture-meme-side architecture-meme-side--zen">
            <header class="architecture-meme-side-head">
              <span class="architecture-meme-label architecture-meme-label--calm">StarMaster brain</span>
              <p class="architecture-meme-caption">&ldquo;What if we didn&rsquo;t?&rdquo;</p>
            </header>
            <p class="architecture-meme-zen-directive">
              <span class="architecture-meme-chip architecture-meme-chip--datastar">"use datastar"</span>
            </p>
            <div class="architecture-meme-zen-core">
              <a
                class="architecture-meme-zen-brand"
                href="https://data-star.dev"
                target="_blank"
                rel="noreferrer"
              >
                <img
                  class="architecture-meme-zen-logo"
                  src="${staticSrc("datastar-rocket-48.png")}"
                  alt="Datastar"
                  width="56"
                  height="56"
                  loading="lazy"
                  decoding="async"
                />
                <span class="architecture-meme-zen-word">Datastar</span>
                <span class="architecture-meme-zen-link-hint">data-star.dev</span>
              </a>
              <span class="architecture-meme-zen-equals">=</span>
              <span class="architecture-meme-zen-rest">the whole client</span>
            </div>
            <ul class="architecture-meme-zen-list">
              <li>Full HTML per click (MPA)</li>
              <li><code>data-on</code> / <code>data-bind</code> instead of hook soup</li>
              <li>SSE morphs what changed&mdash;not your entire mental model</li>
              <li>
                Cart badge moves <em>after</em> SQLite commits&mdash;no optimistic fiction, no undo
                theater
              </li>
            </ul>
            <p class="architecture-meme-footnote architecture-meme-footnote--zen">
              No <code>useEffect</code> detox plan required.
            </p>
          </article>
        </div>

        <aside class="architecture-meme-truth" aria-labelledby="architecture-meme-truth-heading">
          <h3 id="architecture-meme-truth-heading" class="architecture-meme-truth-title">
            No optimistic-update lie
          </h3>
          <div class="architecture-meme-truth-body">
            <p class="architecture-meme-truth-line architecture-meme-truth-line--lie">
              <span class="architecture-meme-truth-label" aria-hidden="true">SPA mode</span>
              Fake it, flash a spinner, fix it later&mdash;hope the user blinked.
            </p>
            <p class="architecture-meme-truth-line architecture-meme-truth-line--fact">
              <span class="architecture-meme-truth-label" aria-hidden="true">This app</span>
              <strong>Add to cart</strong> fires on <code>mousedown</code>, the server writes the line to
              the DB, then SSE patches the badge and a one-shot success toast. What you see is what got
              committed&mdash;not a promise wearing a cart costume.
            </p>
          </div>
          <p class="architecture-meme-truth-kicker">
            Zero add-to-cart loading skeletons&mdash;still feels instant because the request leaves on
            <code>mousedown</code>, not after a suspense waterfall auditions for your attention.
          </p>
        </aside>

        <p class="architecture-meme-punchline">
          <span aria-hidden="true">🧃</span> Not a framework war&mdash;a permission slip to ship without
          inventing client state for every aisle.
        </p>
      </section>

      <section
        class="architecture-js-compare"
        aria-labelledby="architecture-js-compare-heading"
      >
        <header class="architecture-js-compare-head">
          <h2 id="architecture-js-compare-heading">Comparing NextFaster with StarMaster</h2>
          <p class="architecture-js-compare-lede">
            NextFaster is a speed-running art piece: PPR shells, prefetch on
            <code>mousedown</code>, image warm-up pipelines&mdash;the works. Fair. StarMaster is the
            same catalog fantasy with a browser budget closer to a single npm dependency. Measured on the
            wire (Brotli), first visit, catalog home&mdash;not theory.
          </p>
        </header>

        <div
          class="architecture-js-bars"
          role="img"
          aria-label="JavaScript transferred on first load: NextFaster about 723 KiB versus StarMaster about 39 KiB"
        >
          <div class="architecture-js-bar-row architecture-js-bar-row--next">
            <div class="architecture-js-bar-meta">
              <span class="architecture-js-bar-name">NextFaster</span>
              <span class="architecture-js-bar-stat">
                <strong>723&nbsp;KiB</strong> transferred &middot; 12 script chunks
              </span>
            </div>
            <div class="architecture-js-bar-track" style="--bar-fill: 100%">
              <span class="architecture-js-bar-fill" aria-hidden="true"></span>
            </div>
            <p class="architecture-js-bar-quip">
              Hydration, routing, prefetches&mdash;a whole pit crew before you click.
            </p>
          </div>

          <div class="architecture-js-bar-row architecture-js-bar-row--star">
            <div class="architecture-js-bar-meta">
              <span class="architecture-js-bar-name">StarMaster</span>
              <span class="architecture-js-bar-stat">
                <strong>39&nbsp;KiB</strong> transferred &middot; 3 script files
              </span>
            </div>
            <div class="architecture-js-bar-track" style="--bar-fill: 5.4%">
              <span class="architecture-js-bar-fill" aria-hidden="true"></span>
            </div>
            <p class="architecture-js-bar-quip">
              <code>datastar.js</code>, <code>theme.js</code>, scroll plugin&mdash;that&rsquo;s the gang.
            </p>
          </div>
        </div>

        <div class="architecture-js-ratio">
          <span class="architecture-js-ratio-badge" aria-hidden="true">~19&times;</span>
          <p>
            That&rsquo;s roughly <strong>nineteen times</strong> more JavaScript before you scroll a
            category&mdash;not counting the prefetch tabs open in the background, humming
            &ldquo;almost there&hellip;&rdquo;
          </p>
        </div>

        <div class="architecture-js-prefetch">
          <h3 class="architecture-js-prefetch-title">Preloading vs. just&hellip; showing up</h3>
          <div class="architecture-compare-grid architecture-compare-grid--prefetch">
            <article class="architecture-vs-card">
              <h4 class="architecture-vs-heading">NextFaster UX recipe</h4>
              <ul class="architecture-prose architecture-prose--plain">
                <li>PPR static shells streamed from the edge</li>
                <li>Link + image prefetch ahead of your click</li>
                <li>
                  <code>onMouseDown</code> navigation (beats default <code>mouseup</code>)
                </li>
                <li>Feels instant&mdash;because the client already did homework</li>
              </ul>
            </article>
            <article class="architecture-vs-card architecture-vs-card--accent">
              <h4 class="architecture-vs-heading">StarMaster UX recipe</h4>
              <ul class="architecture-prose architecture-prose--plain">
                <li>Real HTML document per navigation (MPA)</li>
                <li>Search + cart via SSE element patches</li>
                <li>
                  <code>data-on</code> / <code>@get</code>&mdash;no route manifest to download
                </li>
                <li>Feels snappy&mdash;because the answer is the page, not a JSON side quest</li>
              </ul>
            </article>
          </div>
          <p class="architecture-js-prefetch-punch">
            Nobody&rsquo;s wrong here&mdash;NextFaster chose to prefetch tomorrow so today feels
            frictionless. We chose HTML now and jokes later. Same shelves. Different cafeteria sizes.
          </p>
        </div>

        <p class="architecture-js-compare-footnote">
          Numbers captured from <code>localhost:3344</code> and
          <a href="https://next-faster.vercel.app/" target="_blank" rel="noreferrer"
            >next-faster.vercel.app</a
          >
          (Nov&nbsp;25,&nbsp;2026). This docs page adds Highlight.js (~137&nbsp;KiB Brotli) for code
          samples only&mdash;the storefront doesn&rsquo;t.
        </p>
      </section>

      <div
        class="architecture-tabs-wrap"
        role="tablist"
        aria-label="Architecture topics"
      >
        ${tabs.map((t) => archTabBtn(t.id, t.label))}
      </div>

      <div class="architecture-tabpanels">
        ${archPanel(
          "compare",
          "Same product goals, simpler shape",
          html`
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
                  <li>Small <code>data-signals</code> for form mode, search query, tabs</li>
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
          `,
        )}

        ${archPanel(
          "datastar",
          "Backend-driven UI in HTML attributes",
          html`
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
                  input and patches the dropdown; auth forms post without a full-page reload.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>Signals</dt>
                <dd>
                  Tiny client state only where the server does not own it: login vs signup mode,
                  <code>$tabId</code>, search <code>$q</code>. Cart counts and line items come from
                  the server, not a client store.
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
          `,
        )}

        ${archPanel(
          "sse",
          "Optional live sync (Server-Sent Events)",
          html`
            <p class="architecture-lead">
              Long-lived <code>GET /live</code> is <strong>optional</strong>. Layout defaults to
              <code>liveSubscribe: true</code>, but pages that do not need cross-place sync turn it off
              (<code>/architecture</code>, <code>/analytics</code>, seeding). Most interactions work
              without it: SSR on navigation, HTML morph on <code>@get</code>/<code>@post</code>, or
              <strong>one-shot</strong> SSE on the same request (auth errors; add-to-cart toast falls
              back here when the page <code>/live</code> track is not ready).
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
                <strong>When you do not</strong> — Read-only or isolated pages
                (<code>liveSubscribe: false</code>), or rare POST fallbacks when long-lived
                <code>/live</code> is unavailable (auth errors, add-to-cart before the socket is up).
              </li>
              <li>
                <strong>Topics</strong> — <code>liveProfile</code> picks <code>/live?topics=…</code>:
                <code>cart.badge</code> everywhere; <code>cart.lines</code> on <code>/order</code>;
                <code>orders.history</code> on order history; <code>cart.feedback</code> on product
                pages. Search and add-to-cart feedback use <code>${"page:${pageInstanceId}"}</code> so
                only that document’s UI updates—not other tabs.
              </li>
            </ul>

            <h3 class="architecture-subhead">Plain web APIs</h3>
            <p class="architecture-lead architecture-lead--tight">
              No socket library on the client. Datastar opens the stream with <code>@get</code>; the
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
                <strong>Mutations</strong> — Cart/checkout often return <code>204</code>; updates
                ride the already-open <code>/live</code> socket on every subscribed tab.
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
              SSR still renders the first paint (badge count, cart lines). Live SSE only bridges the
              gap between navigations and tabs—optional glue, not a second frontend runtime.
            </p>
          `,
        )}

        ${archPanel(
          "server",
          "SSR-first backend",
          html`
            <p class="architecture-lead">
              Hono + <code>hono/html</code> render pages and fragments. Bun runs the app and SQLite
              (WAL) holds catalog, sessions, and carts. Nothing here requires a Node SSR pipeline or
              a separate API-only SPA.
            </p>

            <dl class="architecture-stack-dl">
              <div class="architecture-stack-row">
                <dt>Pages</dt>
                <dd>
                  Routes in <code>src/routes/pages.ts</code> assemble layout chrome once; page modules
                  in <code>src/pages/</code> return static template HTML. Shared pieces (cart line,
                  header, sidebar) are plain functions—not components with lifecycle.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>API</dt>
                <dd>
                  <code>src/routes/api.ts</code> serves search HTML, cart/auth actions, and health.
                  Datastar requests get HTTP <code>200</code> with patch bodies so morph always runs.
                </dd>
              </div>
              <div class="architecture-stack-row">
                <dt>Auth & cart</dt>
                <dd>
                  HTTP-only session cookie; guests keyed by <code>tab_id</code>. Cart rows merge on
                  login. Checkout writes mock orders; history pages SSR the first page, then SSE can
                  append after checkout.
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
          `,
        )}
      </div>

      <footer class="architecture-credits">
        <p>
          Source:
          <a href="https://github.com/aerojeyenth/StarMaster" target="_blank" rel="noreferrer"
            >github.com/aerojeyenth/StarMaster</a
          >
          · catalog data from
          <a href="https://next-faster.vercel.app/" target="_blank" rel="noreferrer"
            >NextFaster demo</a
          >
          /
          <a href="https://github.com/ethanniser/NextFaster" target="_blank" rel="noreferrer"
            >source</a
          >
          · UI runtime
          <a href="https://data-star.dev" target="_blank" rel="noreferrer">Datastar</a>.
        </p>
      </footer>
    </div>
  `;
}
