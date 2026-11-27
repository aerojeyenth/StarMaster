export const compareHonoFragment = `import { html } from "hono/html";

export function CartBadge(count: number) {
  if (count <= 0) {
    return html\`<span id="cart-badge" class="cart-badge" hidden></span>\`;
  }
  return html\`<span id="cart-badge" class="cart-badge">\${count}</span>\`;
}`;

export const compareReactFragment = `export function CartBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span id="cart-badge" className="cart-badge">
      {count}
    </span>
  );
}`;

export const compareHonoPage = `// src/pages/product/index.ts — PageModule
export const productModule = {
  loader: (c) => ({ product: lookupProduct(c.req.param("slug")) }),
  meta: (d) => ({ title: d.product.name }),
  Page: (d) => ProductPage(d.product),
};

// src/routes/pages.ts
pages.get("/products/:category/:product", (c) =>
  renderPage(c, productModule, productHttpStatus),
);`;

export const compareNextPage = `// app/layout.tsx wraps every page
export default function RootLayout({ children }) {
  return <html><body><Header />{children}</body></html>;
}

// app/product/[slug]/page.tsx
export default async function Page({ params }) {
  export const product = await getProduct(params.slug);
  return <ProductView product={product} />;
}`;

export const compareReactSearch = `"use client";

import { useEffect, useState } from "react";

export function SearchBox() {
  export const [q, setQ] = useState("");
  export const [results, setResults] = useState<ProductHit[]>([]);
  export const [loading, setLoading] = useState(false);

  useEffect(() => {
    export const term = q.trim();
    if (!term) {
      setResults([]);
      return;
    }
    setLoading(true);
    export const timer = setTimeout(() => {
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

export const compareHonoSearch = `// src/components/layout/search-box.ts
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
