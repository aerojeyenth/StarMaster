export type Collection = {
  id: number;
  name: string;
  slug: string;
};

export type Category = {
  slug: string;
  name: string;
  collection_id: number;
  image_url: string | null;
  product_count: number;
};

export type Subcollection = {
  id: number;
  name: string;
  category_slug: string;
};

export type Subcategory = {
  slug: string;
  name: string;
  subcollection_id: number;
  image_url: string | null;
  product_count: number;
};

export type Product = {
  slug: string;
  name: string;
  description: string;
  price: number;
  subcategory_slug: string;
  category_slug: string | null;
  image_url: string | null;
};

/** Columns needed for the header search dropdown (no description/price). */
export type SearchHit = {
  slug: string;
  name: string;
  subcategory_slug: string;
  category_slug: string | null;
  image_url: string | null;
};

export type User = {
  id: number;
  username: string;
  password_hash: string;
  created_at: string;
  is_guest: boolean;
  tab_id: string | null;
};

export type CartLine = Product & {
  quantity: number;
};

export type OrderRow = {
  id: number;
  po_number: string;
  user_id: number;
  total_cents: number;
  created_at: string;
};

export type OrderItemRow = {
  id: number;
  order_id: number;
  product_slug: string;
  product_name: string;
  category_slug: string;
  subcategory_slug: string;
  image_url: string | null;
  unit_price_cents: number;
  quantity: number;
};

export type OrderHistoryRow = OrderItemRow & {
  po_number: string;
  created_at: string;
};
