import { html, raw } from "hono/html";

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
      ${raw(`data-attr:aria-pressed="$fast_nav ? 'true' : 'false'"`)}
      ${raw(`data-attr:aria-label="$fast_nav ? 'Navigate on click' : 'Navigate on mousedown'"`)}
      ${raw(
        `data-on:click='$fast_nav = !$fast_nav; try { localStorage.setItem("starmaster_nav", $fast_nav ? "mousedown" : "click") } catch (e) {}'`,
      )}
    >
      <span class="visually-hidden">Toggle link navigation</span>
    </button>
    <p
      id="nav-timing-hint"
      class="nav-timing-hint"
      popover="hint"
      role="tooltip"
      ${raw(
        `data-text="$fast_nav ? 'TurboMode: Links load on mousedown.' : 'Normal mode: Links wait for a full onclick.'"`,
      )}
    >
      TurboMode: Links load on mousedown.
    </p>
  `;
}
