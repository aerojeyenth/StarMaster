import { html } from "hono/html";

export function ThemeToggle() {
  return html`
    <button
      type="button"
      class="theme-toggle icon-start icon-only"
      id="theme-toggle"
      aria-pressed="false"
      aria-label="Switch to dark mode"
    >
      <span class="visually-hidden">Toggle color theme</span>
    </button>
  `;
}
