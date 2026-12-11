import type { PageModule } from "@/app/page-module";
import { isCatalogReady } from "@/db/client";
import type { Category } from "@/db/queries";
import { getHomeCatalog } from "@/db/queries";
import { metaDescription } from "@/lib/html";
import { imgSrc } from "@/lib/images";
import { SeedingPage } from "@/pages/seeding/page";
import { HomePage } from "./page";

type HomeData =
  | { mode: "seeding" }
  | {
      mode: "home";
      collections: Array<{ name: string; slug: string; categories: Category[] }>;
      productCount: number;
    };

export const homeModule: PageModule<HomeData> = {
  loader: () => {
    if (!isCatalogReady()) return { mode: "seeding" };
    const { collections, productCount } = getHomeCatalog();
    return { mode: "home", collections, productCount };
  },
  meta: (data) =>
    data.mode === "seeding"
      ? {
          title: "Initializing",
          description: metaDescription(
            "StarMaster is loading the product catalog. Please wait a moment.",
          ),
          withSidebar: false,
          logoOnlyHeader: true,
          liveSubscribe: false,
        }
      : (() => {
          const firstCategory = data.collections[0]?.categories[0];
          return {
            title: "Fast 1M-SKU catalog with live cart & search",
            description: metaDescription(
              `Explore ${data.productCount.toLocaleString()} products across ${data.collections.length} collections on StarMaster—server-rendered shelves with live cart and search. Built with Hono, Bun, and Datastar for speed, not spinners.`,
            ),
            lcpImageUrl: firstCategory
              ? imgSrc(firstCategory.image_url, { width: 48, quality: 65 })
              : undefined,
          };
        })(),
  Page: (data) =>
    data.mode === "seeding" ? SeedingPage() : HomePage(data.collections, data.productCount),
};
