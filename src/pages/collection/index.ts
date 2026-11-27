import type { Context } from "hono";
import type { PageModule } from "@/app/page-module";
import { defaultNotFoundMeta } from "@/app/page-response";
import type { Category, Collection } from "@/db/queries";
import { getCollectionDetails } from "@/db/queries";
import type { AppVariables } from "@/lib/auth";
import { breadcrumbsForCollection } from "@/lib/breadcrumbs";
import { metaDescription } from "@/lib/html";
import { NotFoundPage } from "@/pages/not-found/page";
import { CollectionPage } from "./page";

type CollectionData =
  | { found: false; message: string }
  | { found: true; collection: Collection; categories: Category[] };

export function collectionHttpStatus(data: CollectionData): 200 | 404 {
  return data.found ? 200 : 404;
}

export const collectionModule: PageModule<CollectionData> = {
  loader: (c: Context<{ Variables: AppVariables }>) => {
    const slug = decodeURIComponent(c.req.param("collection") ?? "");
    const details = getCollectionDetails(slug);
    if (!details) {
      return { found: false, message: "Collection not found" };
    }
    return {
      found: true,
      collection: details.collection,
      categories: details.categories,
    };
  },
  meta: (data) =>
    data.found
      ? {
          title: data.collection.name,
          description: metaDescription(
            `Shop the ${data.collection.name} collection—${data.categories.length} categories on StarMaster.`,
          ),
          breadcrumbs: breadcrumbsForCollection(data.collection),
          activeCollectionSlug: data.collection.slug,
          activeCollectionAriaCurrent: "page",
        }
      : defaultNotFoundMeta(data.message),
  Page: (data) =>
    data.found ? CollectionPage(data.collection, data.categories) : NotFoundPage(data.message),
};
