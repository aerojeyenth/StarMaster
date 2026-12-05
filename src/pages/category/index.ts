import type { Context } from "hono";
import type { PageModule } from "@/app/page-module";
import { collectionNavMeta, defaultNotFoundMeta } from "@/app/page-response";
import type { Category } from "@/db/queries";
import { getCategoryDetails } from "@/db/queries";
import type { AppVariables } from "@/lib/auth";
import { breadcrumbsForCategory } from "@/lib/breadcrumbs";
import { metaDescription } from "@/lib/html";
import { NotFoundPage } from "@/pages/not-found/page";
import { CategoryPage } from "./page";

type CategoryData =
  | { found: false; message: string }
  | {
      found: true;
      category: Category;
      subcollections: NonNullable<ReturnType<typeof getCategoryDetails>>["subcollections"];
    };

export function categoryHttpStatus(data: CategoryData): 200 | 404 {
  return data.found ? 200 : 404;
}

export const categoryModule: PageModule<CategoryData> = {
  loader: (c: Context<{ Variables: AppVariables }>) => {
    const categorySlug = decodeURIComponent(c.req.param("category") ?? "");
    const details = getCategoryDetails(categorySlug);
    if (!details) {
      return { found: false, message: "Category not found" };
    }
    return {
      found: true,
      category: details.category,
      subcollections: details.subcollections,
    };
  },
  meta: (data) =>
    data.found
      ? {
          title: data.category.name,
          description: metaDescription(
            `Browse ${data.category.product_count.toLocaleString()} products in ${data.category.name} on StarMaster.`,
          ),
          breadcrumbs: breadcrumbsForCategory(data.category),
          pageStyles: ["catalog-list"],
          ...collectionNavMeta(data.category.slug),
        }
      : defaultNotFoundMeta(data.message),
  Page: (data) =>
    data.found ? CategoryPage(data.category, data.subcollections) : NotFoundPage(data.message),
};
