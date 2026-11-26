import { html } from "hono/html";
import { ThemeToggle } from "./theme-toggle";

export function Footer() {
  return html`
    <footer class="site-footer site-footer--brand-dock">
      <div class="footer-inner">
        <a href="/" class="footer-logo"
          ><span class="logo-mark" aria-hidden="true">✦</span> StarMaster</a
        >
        <nav class="footer-links footer-center" aria-label="Site">
          <a href="/architecture" class="footer-link">Architecture</a>
          <a href="/analytics" class="footer-link">Analytics</a>
          <a
            href="https://github.com/aerojeyenth/StarMaster"
            target="_blank"
            rel="noreferrer"
            class="footer-link footer-source-link icon-start icon-only"
          >
            <span class="visually-hidden">View source on GitHub</span>
          </a>
        </nav>
        ${ThemeToggle()}
      </div>
    </footer>
  `;
}
