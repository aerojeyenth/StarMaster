import { html } from "hono/html";

export function Footer() {
  return html`
    <footer class="site-footer">
      <div class="footer-links">
        <span>Home</span><span>|</span>
        <span>FAQ</span><span>|</span>
        <span>Returns</span><span>|</span>
        <span>Careers</span><span>|</span>
        <span>Contact</span>
      </div>
      <div class="footer-note">
        <span>
          By using this website, you agree to check out the
          <a
            href="https://github.com/ethanniser/NextFaster"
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
