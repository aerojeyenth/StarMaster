import { html, raw } from "hono/html";

export const architectureTabs = [
  { id: "compare", label: "vs React" },
  { id: "datastar", label: "Datastar" },
  { id: "sse", label: "Live SSE" },
  { id: "server", label: "Server" },
] as const;

export type ArchitectureTabId = (typeof architectureTabs)[number]["id"];

export function archCodeSample(source: string, language = "typescript") {
  const escaped = source.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return html`<pre class="architecture-code" tabindex="0"><code class="language-${language}">${raw(escaped)}</code></pre>`;
}

export function archTabBtn(id: ArchitectureTabId, label: string) {
  return html`
    <button
      type="button"
      role="tab"
      class="architecture-tab-btn"
      id="arch-tab-${id}"
      aria-controls="arch-panel-${id}"
      ${raw(`data-on:click="$_archTab = '${id}'"`)}
      ${raw(`data-attr:aria-selected="$_archTab === '${id}' ? 'true' : 'false'"`)}
      ${raw(`data-attr:tabindex="$_archTab === '${id}' ? '0' : '-1'"`)}
    >
      ${label}
    </button>
  `;
}

export function archPanel(id: ArchitectureTabId, title: string, body: ReturnType<typeof html>) {
  return html`
    <section
      role="tabpanel"
      class="architecture-tab-panel"
      id="arch-panel-${id}"
      aria-labelledby="arch-tab-${id}"
      ${raw(`data-show="$_archTab === '${id}'"`)}
      ${raw(id === "compare" ? "" : 'style="display: none"')}
    >
      <h2 class="architecture-tab-title">${title}</h2>
      ${body}
    </section>
  `;
}
