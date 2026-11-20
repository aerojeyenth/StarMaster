import { html } from "hono/html";

export function Footer() {
  return html`
    <footer class="site-footer">
      <div class="footer-inner">
        <nav class="footer-links" aria-label="Site">
          <a href="/" class="footer-link">Home</a>
          <a href="/architecture" class="footer-link">Architecture</a>
        </nav>
        <p class="footer-legal">
          <span class="footer-brand">StarMaster</span>
          ·
          <a
            href="https://github.com/aerojeyenth/StarMaster"
            target="_blank"
            rel="noreferrer"
            >Source</a
          >
        </p>
        <div class="footer-utilities">
          <button
            type="button"
            class="theme-toggle icon-start"
            id="theme-toggle"
            aria-pressed="false"
            aria-label="Switch to dark mode"
          >
            <span class="visually-hidden">Toggle color theme</span>
          </button>
        </div>
      </div>
    </footer>
  `;
}
