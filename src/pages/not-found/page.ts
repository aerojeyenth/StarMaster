import { html } from "hono/html";

export function NotFoundPage(message = "Page not found") {
  return html`
    <div class="catalog-page">
      <h1 id="main-heading" tabindex="-1">404</h1>
      <p>${message}</p>
      <a href="/">Back home</a>
    </div>
  `;
}
