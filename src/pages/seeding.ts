import { html } from "hono/html";

export function SeedingPage() {
  return html`
    <div class="catalog-page">
      <h1 id="main-heading" tabindex="-1">Initializing catalog…</h1>
      <p>The product database is being imported. Refresh in a moment.</p>
    </div>
  `;
}
