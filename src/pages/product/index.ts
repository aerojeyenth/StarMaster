import type { Context } from "hono";
import type { PageModule } from "@/app/page-module";
import { collectionNavMeta, defaultNotFoundMeta } from "@/app/page-response";
import type { Product } from "@/db/queries";
import { getProductDetails, getRelatedProducts, isProductOnWishlist } from "@/db/queries";
import type { AppVariables } from "@/lib/auth";
import { type AuthUser, isRegisteredUser } from "@/lib/auth";
import { breadcrumbsForProduct } from "@/lib/breadcrumbs";
import { metaDescription } from "@/lib/html";
import { imgSrc } from "@/lib/images";
import { NotFoundPage } from "@/pages/not-found/page";
import { ProductPage } from "./page";

type ProductData =
  | { found: false; message: string }
  | {
      found: true;
      category: string;
      subcategory: string;
      product: Product;
      related: Product[];
      user: AuthUser | null;
      onWishlist: boolean;
    };

export function productHttpStatus(data: ProductData): 200 | 404 {
  return data.found ? 200 : 404;
}

export const productModule: PageModule<ProductData> = {
  loader: (c: Context<{ Variables: AppVariables }>) => {
    const category = decodeURIComponent(c.req.param("category") ?? "");
    const subcategory = decodeURIComponent(c.req.param("subcategory") ?? "");
    const productSlug = decodeURIComponent(c.req.param("product") ?? "");
    const product = getProductDetails(productSlug);
    if (!product) {
      return { found: false, message: "Product not found" };
    }
    const user = c.get("user");
    const registered = isRegisteredUser(user) ? user : null;
    return {
      found: true,
      category,
      subcategory,
      product,
      related: getRelatedProducts(subcategory, product.slug),
      user: registered,
      onWishlist: registered ? isProductOnWishlist(registered.id, product.slug) : false,
    };
  },
  meta: (data) =>
    data.found
      ? {
          title: data.product.name,
          description: metaDescription(`${data.product.name}. ${data.product.description}`),
          liveProfile: "product",
          breadcrumbs: breadcrumbsForProduct(data.category, data.subcategory, data.product),
          pageStyles: ["product", "catalog-list"],
          lcpImageUrl: imgSrc(data.product.image_url, { width: 128, quality: 80 }),
          ...collectionNavMeta(data.category),
        }
      : defaultNotFoundMeta(data.message),
  Page: (data) =>
    data.found
      ? ProductPage(
          data.category,
          data.subcategory,
          data.product,
          data.related,
          data.user,
          data.onWishlist,
        )
      : NotFoundPage(data.message),
};
