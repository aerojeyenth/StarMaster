import type { Context } from "hono";
import type { PageModule } from "@/app/page-module";
import { snapshotDashboardForSsr } from "@/lib/analytics-stream";
import type { AppVariables } from "@/lib/auth";
import { metaDescription } from "@/lib/html";
import { AnalyticsPage } from "./page";

type AnalyticsData = {
  nonce: string;
  dashboardInitial: ReturnType<typeof snapshotDashboardForSsr>;
};

export const analyticsModule: PageModule<AnalyticsData> = {
  loader: (c: Context<{ Variables: AppVariables }>) => ({
    nonce: c.get("secureHeadersNonce") ?? "",
    dashboardInitial: snapshotDashboardForSsr(),
  }),
  meta: () => ({
    title: "Analytics",
    description: metaDescription(
      "Live server analytics—viewers, page views, performance, and SSE-powered charts.",
    ),
    withSidebar: false,
    liveSubscribe: false,
    pageStyles: ["analytics"],
  }),
  Page: (data) => AnalyticsPage(data.nonce, data.dashboardInitial),
};
