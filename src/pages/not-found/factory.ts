import type { PageModule } from "@/app/page-module";
import { defaultNotFoundMeta } from "@/app/page-response";
import { NotFoundPage } from "./page";

export function notFoundModule(message: string): PageModule<{ message: string }> {
  return {
    loader: () => ({ message }),
    meta: (data) => defaultNotFoundMeta(data.message),
    Page: (data) => NotFoundPage(data.message),
  };
}
