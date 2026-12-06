import type { Context } from "hono";
import type { html } from "hono/html";
import type { BreadcrumbItem } from "@/components/layout/breadcrumbs";
import type { SidebarActiveCollection } from "@/components/layout/sidebar";
import type { AppVariables } from "@/lib/auth";
import type { LiveProfile } from "@/lib/live-profile";
import type { PersistScrollTarget } from "@/lib/persist-scroll";

export type LayoutMeta = {
  title?: string;
  description?: string;
  withSidebar?: boolean;
  liveProfile?: LiveProfile;
  breadcrumbs?: BreadcrumbItem[];
  activeCollectionSlug?: string;
  activeCollectionAriaCurrent?: SidebarActiveCollection["ariaCurrent"];
  persistScroll?: PersistScrollTarget[];
  logoOnlyHeader?: boolean;
  liveSubscribe?: boolean;
  datastarIntl?: boolean;
  highlightJs?: boolean;
  /** Extra stylesheets loaded after shared `styles.css` (page-only CSS). */
  pageStyles?: (
    | "architecture"
    | "analytics"
    | "wishlist"
    | "product"
    | "order"
    | "order-history"
    | "catalog-list"
  )[];
  /** LCP candidate image URL for early `<link rel="preload" as="image">`. */
  lcpImageUrl?: string;
};

export type PageModule<TData> = {
  loader: (c: Context<{ Variables: AppVariables }>) => TData;
  meta: (data: TData) => LayoutMeta;
  Page: (data: TData) => ReturnType<typeof html> | string;
};
