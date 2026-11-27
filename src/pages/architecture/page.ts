import { html, raw } from "hono/html";
import { architectureIntro } from "./intro";
import {
  architectureComparePanelBody,
  architecturePanelTitle as compareTitle,
} from "./panels/compare";
import {
  architectureDatastarPanelBody,
  architecturePanelTitle as datastarTitle,
} from "./panels/datastar";
import {
  architectureServerPanelBody,
  architecturePanelTitle as serverTitle,
} from "./panels/server";
import { architectureSsePanelBody, architecturePanelTitle as sseTitle } from "./panels/sse";
import { architectureTabs, archPanel, archTabBtn } from "./ui";

export function ArchitecturePage() {
  return html`
    <div class="architecture-page" ${raw(`data-signals:_arch-tab="'compare'"`)}>
      ${architectureIntro()}

      <div class="architecture-tabs-wrap" role="tablist" aria-label="Architecture topics">
        ${architectureTabs.map((t) => archTabBtn(t.id, t.label))}
      </div>

      <div class="architecture-tabpanels">
        ${archPanel("compare", compareTitle, architectureComparePanelBody())}
        ${archPanel("datastar", datastarTitle, architectureDatastarPanelBody())}
        ${archPanel("sse", sseTitle, architectureSsePanelBody())}
        ${archPanel("server", serverTitle, architectureServerPanelBody())}
      </div>

      <footer class="architecture-credits">
        <p>
          Source:
          <a href="https://github.com/aerojeyenth/StarMaster" target="_blank" rel="noreferrer"
            >github.com/aerojeyenth/StarMaster</a
          >
          · catalog data from
          <a href="https://next-faster.vercel.app/" target="_blank" rel="noreferrer"
            >NextFaster demo</a
          >
          /
          <a href="https://github.com/ethanniser/NextFaster" target="_blank" rel="noreferrer"
            >source</a
          >
          · UI runtime
          <a href="https://data-star.dev" target="_blank" rel="noreferrer">Datastar</a>.
        </p>
      </footer>
    </div>
  `;
}
