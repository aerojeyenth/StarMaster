import type { Context } from "hono";
import type { PageModule } from "@/app/page-module";
import { collectionNavMeta, defaultNotFoundMeta } from "@/app/page-response";
import type { Product, Subcategory } from "@/db/queries";
import { getSubcategoryDetails } from "@/db/queries";
import type { AppVariables } from "@/lib/auth";
import { breadcrumbsForSubcategory } from "@/lib/breadcrumbs";
import { metaDescription } from "@/lib/html";
import { imgSrc } from "@/lib/images";
import { NotFoundPage } from "@/pages/not-found/page";
import { SubcategoryPage } from "./page";

type SubcategoryData =
  | { found: false; message: string }
  | { found: true; category: string; subcategory: Subcategory; products: Product[] };

export function subcategoryHttpStatus(data: SubcategoryData): 200 | 404 {
  return data.found ? 200 : 404;
}

export const subcategoryModule: PageModule<SubcategoryData> = {
  loader: (c: Context<{ Variables: AppVariables }>) => {
    const category = decodeURIComponent(c.req.param("category") ?? "");
    const subcategorySlug = decodeURIComponent(c.req.param("subcategory") ?? "");
    const details = getSubcategoryDetails(subcategorySlug);
    if (!details) {
      return { found: false, message: "Subcategory not found" };
    }
    return {
      found: true,
      category,
      subcategory: details.subcategory,
      products: details.products,
    };
  },
  meta: (data) =>
    data.found
      ? {
          title: data.subcategory.name,
          description: metaDescription(
            `Browse ${data.subcategory.product_count.toLocaleString()} products in ${data.subcategory.name} on StarMaster.`,
          ),
          breadcrumbs: breadcrumbsForSubcategory(data.category, data.subcategory),
          pageStyles: ["catalog-list"],
          lcpImageUrl: data.products[0]
            ? imgSrc(data.products[0].image_url, { width: 48, quality: 65 })
            : undefined,
          ...collectionNavMeta(data.category),
        }
      : defaultNotFoundMeta(data.message),
  Page: (data) =>
    data.found
      ? SubcategoryPage(data.category, data.subcategory, data.products)
      : NotFoundPage(data.message),
};
