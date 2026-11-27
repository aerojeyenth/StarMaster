import { html, raw } from "hono/html";
import type { WishlistBoard, WishlistColumnRow, WishlistItemRow } from "@/db/queries";
import type { LivePatch } from "@/lib/datastar";
import { imgSrc } from "@/lib/images";
import { htmlString } from "@/lib/html/render-string";

export const WISHLIST_BOARD_ID = "wishlist-board";

function itemsForColumn(items: WishlistItemRow[], columnId: number) {
  return items.filter((i) => i.column_id === columnId);
}

function WishlistCard(item: WishlistItemRow) {
  const cat = item.category_slug ?? "unknown";
  const href = `/products/${encodeURIComponent(cat)}/${encodeURIComponent(item.subcategory_slug)}/${encodeURIComponent(item.slug)}`;
  return html`
    <li
      class="wishlist-card"
      data-product-slug="${item.slug}"
      id="wishlist-card-${item.slug}"
    >
      <span class="wishlist-card-drag-handle" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
          <circle cx="5" cy="3.5" r="1.25"></circle>
          <circle cx="11" cy="3.5" r="1.25"></circle>
          <circle cx="5" cy="8" r="1.25"></circle>
          <circle cx="11" cy="8" r="1.25"></circle>
          <circle cx="5" cy="12.5" r="1.25"></circle>
          <circle cx="11" cy="12.5" r="1.25"></circle>
        </svg>
      </span>
      <a href="${href}" class="wishlist-card-link" data-no-prefetch draggable="false">
        <img
          class="wishlist-card-img"
          src="${imgSrc(item.image_url, { width: 64, quality: 75 })}"
          alt=""
          width="64"
          height="64"
          loading="lazy"
          decoding="async"
        />
        <span class="wishlist-card-body">
          <span class="wishlist-card-name">${item.name}</span>
          <span class="wishlist-card-price">$${Number(item.price).toFixed(2)}</span>
        </span>
      </a>
      <form
        class="wishlist-card-remove"
        data-on:submit__prevent="@post('/api/wishlist/remove', { contentType: 'form' })"
      >
        <input type="hidden" name="productSlug" value="${item.slug}" />
        <button type="submit" class="btn-ghost icon-only" aria-label="Remove from wishlist">
          <span aria-hidden="true">×</span>
        </button>
      </form>
    </li>
  `;
}

function WishlistColumn(column: WishlistColumnRow, items: WishlistItemRow[]) {
  const cards = itemsForColumn(items, column.id);
  const isInbox = column.is_inbox === 1;

  return html`
    <section class="wishlist-column" aria-labelledby="wishlist-col-title-${column.id}">
      <header class="wishlist-column-header">
        ${
          isInbox
            ? html`<h2 id="wishlist-col-title-${column.id}" class="wishlist-column-title">${column.title}</h2>`
            : html`
              <form
                class="wishlist-column-rename"
                data-on:submit__prevent="@post('/api/wishlist/columns/rename', { contentType: 'form' })"
              >
                <input type="hidden" name="columnId" value="${column.id}" />
                <label class="visually-hidden" for="wishlist-col-input-${column.id}">Column title</label>
                <input
                  id="wishlist-col-input-${column.id}"
                  class="wishlist-column-title-input"
                  type="text"
                  name="title"
                  value="${column.title}"
                  maxlength="80"
                />
                <button type="submit" class="btn-ghost btn-sm">Save</button>
              </form>
            `
        }
        ${
          isInbox
            ? raw("")
            : html`
              <form
                data-on:submit__prevent="@post('/api/wishlist/columns/delete', { contentType: 'form' })"
              >
                <input type="hidden" name="columnId" value="${column.id}" />
                <button type="submit" class="btn-ghost btn-sm" aria-label="Delete column">Delete</button>
              </form>
            `
        }
      </header>
      <ul
        class="wishlist-column-list"
        data-wishlist-column-id="${column.id}"
        data-init="window.WishlistBoard?.mountList(el)"
        aria-label="${column.title}"
      >
        ${cards.map((item) => WishlistCard(item))}
      </ul>
    </section>
  `;
}

export function WishlistBoardHtml(board: WishlistBoard) {
  return html`
    <div
      id="${WISHLIST_BOARD_ID}"
      class="wishlist-board"
      ${raw(`data-on:wishlist-move="const d=evt.detail; @post('/api/wishlist/move?productSlug=' + encodeURIComponent(d.productSlug) + '&columnId=' + d.columnId + '&position=' + d.position)"`)}
    >
      <div class="wishlist-columns">
        ${board.columns.map((col) => WishlistColumn(col, board.items))}
        <section class="wishlist-column wishlist-column--add" aria-label="Add column">
          <form
            class="wishlist-add-column"
            data-on:submit__prevent="@post('/api/wishlist/columns', { contentType: 'form' })"
          >
            <label class="visually-hidden" for="wishlist-new-column">New column name</label>
            <input
              id="wishlist-new-column"
              type="text"
              name="title"
              placeholder="e.g. Summer BBQ"
              maxlength="80"
              required
            />
            <button type="submit" class="btn-outline">Add column</button>
          </form>
        </section>
      </div>
    </div>
  `;
}

export function WishlistBoardString(board: WishlistBoard): string {
  return htmlString(WishlistBoardHtml(board));
}

export function liveWishlistBoardPatch(board: WishlistBoard): LivePatch {
  return {
    topic: "wishlist.board",
    html: WishlistBoardString(board),
    mode: "outer",
  };
}

export function wishlistBoardSsePatch(board: WishlistBoard) {
  return { html: WishlistBoardString(board), mode: "outer" as const };
}