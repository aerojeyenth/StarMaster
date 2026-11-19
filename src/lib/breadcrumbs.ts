import type { BreadcrumbItem } from "../components/layout/breadcrumbs";
import { getCatalogSnapshot, getSubcategoryBySlug } from "../db/catalog-cache";
import type { Category, Collection, Product, Subcategory } from "../db/types";

const HOME: BreadcrumbItem = { label: "Home", href: "/" };

function collectionById(id: number): Collection | undefined {
  return getCatalogSnapshot().collections.find((c) => c.id === id);
}

export function collectionSlugForCategorySlug(categorySlug: string): string | undefined {
  const category = getCatalogSnapshot().categoriesBySlug.get(categorySlug);
  if (!category) return undefined;
  return collectionById(category.collection_id)?.slug;
}

function collectionCrumb(collection: Collection): BreadcrumbItem {
  return { label: collection.name, href: `/${collection.slug}` };
}

function categoryCrumb(category: Category): BreadcrumbItem {
  return { label: category.name, href: `/products/${category.slug}` };
}

function subcategoryCrumb(categorySlug: string, subcategory: Subcategory): BreadcrumbItem {
  return {
    label: subcategory.name,
    href: `/products/${categorySlug}/${subcategory.slug}`,
  };
}

export function breadcrumbsForCollection(collection: Collection): BreadcrumbItem[] {
  return [HOME, { label: collection.name, href: `/${collection.slug}` }];
}

export function breadcrumbsForCategory(category: Category): BreadcrumbItem[] {
  const collection = collectionById(category.collection_id);
  if (!collection) {
    return [HOME, categoryCrumb(category)];
  }
  return [HOME, collectionCrumb(collection), categoryCrumb(category)];
}

export function breadcrumbsForSubcategory(
  categorySlug: string,
  subcategory: Subcategory,
): BreadcrumbItem[] {
  const snap = getCatalogSnapshot();
  const category = snap.categoriesBySlug.get(categorySlug);
  if (!category) {
    return [HOME, subcategoryCrumb(categorySlug, subcategory)];
  }
  const collection = collectionById(category.collection_id);
  if (!collection) {
    return [HOME, categoryCrumb(category), subcategoryCrumb(categorySlug, subcategory)];
  }
  return [
    HOME,
    collectionCrumb(collection),
    categoryCrumb(category),
    subcategoryCrumb(categorySlug, subcategory),
  ];
}

export function breadcrumbsForProduct(
  categorySlug: string,
  subcategorySlug: string,
  product: Product,
): BreadcrumbItem[] {
  const snap = getCatalogSnapshot();
  const category = snap.categoriesBySlug.get(categorySlug);
  const subcategory = getSubcategoryBySlug(subcategorySlug);

  const productCrumb: BreadcrumbItem = {
    label: product.name,
    href: `/products/${categorySlug}/${subcategorySlug}/${product.slug}`,
  };

  if (!category) {
    if (!subcategory) {
      return [HOME, productCrumb];
    }
    return [HOME, subcategoryCrumb(categorySlug, subcategory), productCrumb];
  }

  const collection = collectionById(category.collection_id);
  const subCrumb: BreadcrumbItem = subcategory
    ? subcategoryCrumb(categorySlug, subcategory)
    : {
        label: subcategorySlug,
        href: `/products/${categorySlug}/${subcategorySlug}`,
      };

  if (!collection) {
    return [HOME, categoryCrumb(category), subCrumb, productCrumb];
  }

  return [HOME, collectionCrumb(collection), categoryCrumb(category), subCrumb, productCrumb];
}
