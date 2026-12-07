import { html, raw } from "hono/html";
import { staticSrc } from "@/lib/cdn";

/** One CWV cell: winner highlighted over the other, then Datastar−Remix Δ. */
function cwvMetric(
  datastar: string,
  remix: string,
  delta: string,
  winner: "datastar" | "remix" = "datastar",
) {
  const bestLabel = winner === "datastar" ? "Datastar" : "Remix&nbsp;3";
  const otherLabel = winner === "datastar" ? "Remix&nbsp;3" : "Datastar";
  const best = winner === "datastar" ? datastar : remix;
  const other = winner === "datastar" ? remix : datastar;
  return html`
    <span class="architecture-cwv-metric">
      <span class="architecture-cwv-best">
        <span class="architecture-cwv-tag">${raw(bestLabel)}</span>
        <span class="architecture-cwv-val">${best}</span>
      </span>
      <span class="architecture-cwv-other">
        <span class="architecture-cwv-tag">${raw(otherLabel)}</span>
        <span class="architecture-cwv-val">${other}</span>
      </span>
      <span class="architecture-cwv-delta">${delta}</span>
    </span>
  `;
}

export function architectureIntro() {
  return html`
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
                <strong>39&nbsp;KiB</strong> transferred &middot; 3 script files on catalog routes
              </span>
            </div>
            <div class="architecture-js-bar-track" style="--bar-fill: 5.4%">
              <span class="architecture-js-bar-fill" aria-hidden="true"></span>
            </div>
            <p class="architecture-js-bar-quip">
              <code>datastar.js</code>, <code>theme.js</code>, scroll plugin&mdash;that&rsquo;s the gang.
              <code>/wishlist</code> adds <code>wishlist-board.js</code>.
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

        <div class="architecture-cwv" aria-labelledby="architecture-cwv-heading">
          <header class="architecture-cwv-head">
            <h3 id="architecture-cwv-heading" class="architecture-cwv-title">
              Same catalog, two runtimes
            </h3>
            <p class="architecture-cwv-lede">
              Apples-to-apples Core Web Vitals against the
              <a href="https://starmaster-remix.unpkg.workers.dev/" target="_blank" rel="noreferrer"
                >Remix&nbsp;3 twin</a
              >
              on shared routes. Desktop cold cache, median of five interleaved Playwright runs
              (1440&times;900).
            </p>
          </header>
          <p class="architecture-cwv-legend" aria-hidden="true">
            <span class="architecture-cwv-legend-best">Best</span>
            <span>lower is better</span>
            <span class="architecture-cwv-legend-sep" aria-hidden="true">·</span>
            <span class="architecture-cwv-legend-delta">Δ</span>
            <span>Datastar − Remix&nbsp;3</span>
          </p>
          <div
            class="architecture-cwv-wrap"
            tabindex="0"
            role="region"
            aria-labelledby="architecture-cwv-caption"
          >
            <table class="architecture-cwv-table">
              <caption id="architecture-cwv-caption" class="visually-hidden">
                Desktop cold TTFB, LCP, and transferred JavaScript — winner highlighted when faster
                or smaller, with Datastar minus Remix&nbsp;3 delta
              </caption>
              <thead>
                <tr>
                  <th scope="col">Route</th>
                  <th scope="col">TTFB</th>
                  <th scope="col">LCP</th>
                  <th scope="col">JS</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Home</th>
                  <td>${cwvMetric("114ms", "85ms", "+29ms", "remix")}</td>
                  <td>${cwvMetric("256ms", "228ms", "+28ms", "remix")}</td>
                  <td>${cwvMetric("17.7\u00a0KB", "48.8\u00a0KB", "−31.1\u00a0KB")}</td>
                </tr>
                <tr>
                  <th scope="row">Collection</th>
                  <td>${cwvMetric("105ms", "42ms", "+63ms", "remix")}</td>
                  <td>${cwvMetric("248ms", "176ms", "+72ms", "remix")}</td>
                  <td>${cwvMetric("17.7\u00a0KB", "48.8\u00a0KB", "−31.1\u00a0KB")}</td>
                </tr>
                <tr>
                  <th scope="row">Category</th>
                  <td>${cwvMetric("107ms", "47ms", "+60ms", "remix")}</td>
                  <td>${cwvMetric("232ms", "188ms", "+44ms", "remix")}</td>
                  <td>${cwvMetric("17.7\u00a0KB", "48.8\u00a0KB", "−31.1\u00a0KB")}</td>
                </tr>
                <tr>
                  <th scope="row">Subcategory</th>
                  <td>${cwvMetric("115ms", "471ms", "−356ms")}</td>
                  <td>${cwvMetric("248ms", "648ms", "−400ms")}</td>
                  <td>${cwvMetric("17.7\u00a0KB", "48.8\u00a0KB", "−31.1\u00a0KB")}</td>
                </tr>
                <tr>
                  <th scope="row">Product</th>
                  <td>${cwvMetric("119ms", "1634ms", "−1515ms")}</td>
                  <td>${cwvMetric("300ms", "1816ms", "−1516ms")}</td>
                  <td>${cwvMetric("17.7\u00a0KB", "50.6\u00a0KB", "−32.9\u00a0KB")}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="architecture-cwv-footnote">
            Snapshot from
            <a href="https://starmaster.fly.dev/" target="_blank" rel="noreferrer"
              >starmaster.fly.dev</a
            >
            vs
            <a href="https://starmaster-remix.unpkg.workers.dev/" target="_blank" rel="noreferrer"
              >starmaster-remix.unpkg.workers.dev</a
            >
            (Dec&nbsp;7,&nbsp;2026). Each cell highlights the winner, then Datastar − Remix&nbsp;3.
            Regenerate with <code>bun run bench:cwv</code>.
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
                <li>
                  Speculation Rules prefetch same-origin pages at moderate eagerness, skipping API,
                  live streams, cart, orders, and <code>data-no-prefetch</code>
                </li>
                <li>
                  Same-origin links start on <code>mousedown</code> by default. The footer control
                  switches that to a full click and stores <code>starmaster_nav</code>
                </li>
              </ul>
            </article>
          </div>
          <p class="architecture-js-prefetch-punch">
            Nobody&rsquo;s wrong here. NextFaster prefetches so the click is already warm, then
            navigates on <code>mousedown</code>. StarMaster asks the browser to prefetch with
            Speculation Rules and, by default, starts that same full-page load on
            <code>mousedown</code>&mdash;one Datastar listener on the document, not a router. The
            footer control turns it back into a normal click and remembers the choice. Modified
            clicks, new tabs, outside links, and in-page hashes stay with the browser.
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
  `;
}
