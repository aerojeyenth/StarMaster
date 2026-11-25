import { countUserOrders, getOrderHistoryPage } from "../db/queries";
import type { OrderHistoryRow } from "../db/types";

export const ORDER_PAGE_SIZES = [5, 10, 15] as const;
export type OrderPageSize = (typeof ORDER_PAGE_SIZES)[number];
export const DEFAULT_ORDER_PAGE_SIZE: OrderPageSize = 5;

export function coerceOrderPageSize(value: unknown): OrderPageSize {
  const n = typeof value === "string" ? Number(value) : value;
  if (n === 5 || n === 10 || n === 15) return n;
  return DEFAULT_ORDER_PAGE_SIZE;
}

export function clampOrderOffset(
  offset: unknown,
  pageSize: OrderPageSize,
  totalOrders: number,
): number {
  const raw = Math.floor(Number(offset));
  if (!Number.isFinite(raw) || raw <= 0 || totalOrders <= 0) return 0;
  const maxOffset = Math.max(0, Math.ceil(totalOrders / pageSize) - 1) * pageSize;
  return Math.min(raw, maxOffset);
}

function ordersSignals(signals: Record<string, unknown> | null | undefined): {
  offset: unknown;
  pageSize: unknown;
} {
  const orders = signals?.orders;
  if (orders && typeof orders === "object" && !Array.isArray(orders)) {
    const bag = orders as Record<string, unknown>;
    // HTML lowercases `data-bind` keys (`pageSize` → `pagesize`); accept both.
    return {
      offset: bag.offset,
      pageSize: bag.pageSize ?? bag.pagesize,
    };
  }
  return {
    offset: signals?.ordersOffset,
    pageSize: signals?.ordersPageSize,
  };
}

export type OrderHistoryPaging = {
  offset: number;
  pageSize: OrderPageSize;
};

/** Resolve paging from Datastar signals and/or `?page=` / `?size=` (SSR). */
export function parseOrderHistoryPaging(
  totalOrders: number,
  options?: {
    signals?: Record<string, unknown> | null;
    pageQuery?: string;
    sizeQuery?: string;
  },
): OrderHistoryPaging {
  const pageQuery = options?.pageQuery?.trim();
  const sizeQuery = options?.sizeQuery?.trim();

  if (pageQuery || sizeQuery) {
    const pageSize = coerceOrderPageSize(sizeQuery);
    const page = Math.max(1, Math.floor(Number(pageQuery)) || 1);
    const offset = (page - 1) * pageSize;
    return {
      pageSize,
      offset: clampOrderOffset(offset, pageSize, totalOrders),
    };
  }

  const { offset, pageSize } = ordersSignals(options?.signals);
  const coercedSize = coerceOrderPageSize(pageSize);
  return {
    pageSize: coercedSize,
    offset: clampOrderOffset(offset, coercedSize, totalOrders),
  };
}

export type OrderHistoryView = {
  rows: OrderHistoryRow[];
  totalOrders: number;
  offset: number;
  pageSize: OrderPageSize;
};

export function loadOrderHistoryView(
  userId: number,
  options?: {
    signals?: Record<string, unknown> | null;
    pageQuery?: string;
    sizeQuery?: string;
  },
): OrderHistoryView {
  const totalOrders = countUserOrders(userId);
  const { offset, pageSize } = parseOrderHistoryPaging(totalOrders, options);
  const rows = getOrderHistoryPage(userId, offset, pageSize);
  return { rows, totalOrders, offset, pageSize };
}

/** Live SSE and post-checkout: first page at default size. */
export function loadOrderHistoryLiveView(userId: number): OrderHistoryView {
  return loadOrderHistoryView(userId, {
    signals: { orders: { offset: 0, pageSize: DEFAULT_ORDER_PAGE_SIZE } },
  });
}
