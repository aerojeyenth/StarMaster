import { html } from "hono/html";

export function Footer() {
  return html`
    <footer class="site-footer">
      <nav class="footer-links" aria-label="Project">
        <a href="/architecture">Architecture</a>
      </nav>
      <div class="footer-note">
        <span>
          By using this website, you agree to check out the
          <a
            href="https://github.com/aerojeyenth/StarMaster"
            target="_blank"
            rel="noreferrer"
            >Source Code</a
          >
        </span>
        <button
          type="button"
          class="theme-toggle"
          id="theme-toggle"
          aria-pressed="false"
          aria-label="Switch to dark mode"
        >
          Dark mode
        </button>
      </div>
    </footer>
  `;
}
