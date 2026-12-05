import type { PageModule } from "@/app/page-module";
import { metaDescription } from "@/lib/html";
import { ArchitecturePage } from "./page";

export const architectureModule: PageModule<Record<string, never>> = {
  loader: () => ({}),
  meta: () => ({
    title: "Architecture",
    description: metaDescription(
      "Hypermedia architecture for React devs—Hono SSR, Datastar, and SSE instead of a client SPA.",
    ),
    withSidebar: false,
    liveSubscribe: false,
    highlightJs: true,
    pageStyles: ["architecture"],
  }),
  Page: () => ArchitecturePage(),
};
