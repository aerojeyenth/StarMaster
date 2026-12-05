import { html } from "hono/html";

export function NavTimingToggle() {
  return html`
    <button
      type="button"
      class="nav-timing-toggle icon-start icon-only"
      id="nav-timing-toggle"
      interestfor="nav-timing-hint"
      aria-pressed="true"
      aria-label="Navigate on click"
      aria-describedby="nav-timing-hint"
    >
      <span class="visually-hidden">Toggle link navigation</span>
    </button>
    <p
      id="nav-timing-hint"
      class="nav-timing-hint"
      popover="hint"
      role="tooltip"
    >
      TurboMode: Links load on mousedown.
    </p>
  `;
}
