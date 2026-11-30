import { html } from "hono/html";

export function SiteLogo() {
  return html`
    <a href="/" class="logo"
      ><span class="logo-mark" aria-hidden="true">✦</span> StarMaster</a
    >
  `;
}
