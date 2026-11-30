import { html, raw } from "hono/html";
import type { WishlistBoard, WishlistColumnRow, WishlistItemRow } from "@/db/queries";
import type { LivePatch } from "@/lib/datastar";
import { htmlString } from "@/lib/html/render-string";
import { imgSrc } from "@/lib/images";

export const WISHLIST_BOARD_ID = "wishlist-board";
export const WISHLIST_COLUMNS_BODY_ID = "wishlist-columns-body";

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
      <button
        type="button"
        class="wishlist-card-drag-handle"
        aria-label="Drag to move ${item.name}"
      ></button>
      <a href="${href}" class="wishlist-card-link" data-no-prefetch draggable="false">
        <img
          class="wishlist-card-img"
          src="${imgSrc(item.image_url, { width: 96, quality: 80 })}"
          alt=""
          width="72"
          height="72"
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
        <button
          type="submit"
          class="icon-btn wishlist-card-remove-btn"
          aria-label="Remove from wishlist"
        ></button>
      </form>
    </li>
  `;
}

function WishlistColumn(column: WishlistColumnRow, items: WishlistItemRow[]) {
  const cards = itemsForColumn(items, column.id);
  const isInbox = column.is_inbox === 1;
  const count = cards.length;

  return html`
    <section class="wishlist-column" aria-labelledby="wishlist-col-title-${column.id}">
      <header class="wishlist-column-header">
        ${
          isInbox
            ? html`
              <div class="wishlist-column-heading">
                <h2 id="wishlist-col-title-${column.id}" class="wishlist-column-title">${column.title}</h2>
              </div>
              <div class="wishlist-column-actions">
                <span class="wishlist-column-count" aria-label="${count} items">${count}</span>
              </div>
            `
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
                  data-on:blur="if(el.value!==el.defaultValue)el.form.requestSubmit()"
                />
              </form>
            `
        }
        ${
          isInbox
            ? raw("")
            : html`
              <div class="wishlist-column-actions">
                <span class="wishlist-column-count" aria-label="${count} items">${count}</span>
                <form
                  data-on:submit__prevent="@post('/api/wishlist/columns/delete', { contentType: 'form' })"
                >
                  <input type="hidden" name="columnId" value="${column.id}" />
                  <button
                    type="submit"
                    class="icon-btn wishlist-col-delete-btn"
                    aria-label="Delete column"
                  ></button>
                </form>
              </div>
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

export function WishlistColumnsBodyHtml(board: WishlistBoard) {
  return html`
    <div id="${WISHLIST_COLUMNS_BODY_ID}">
      ${board.columns.map((col) => WishlistColumn(col, board.items))}
    </div>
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
        ${WishlistColumnsBodyHtml(board)}
        <section class="wishlist-column wishlist-column--add">
          <form
            class="wishlist-add-column"
            aria-labelledby="wishlist-add-column-heading"
            ${raw(`data-on:submit__prevent="@post('/api/wishlist/columns', { contentType: 'form' }).then(() => window.WishlistBoard?.afterAddColumn(el))"`)}
          >
            <h2 id="wishlist-add-column-heading" class="wishlist-add-column-heading">
              <span class="wishlist-add-column-heading-icon" aria-hidden="true"></span>
              Add a list
            </h2>
            <label class="wishlist-add-column-label" for="wishlist-new-column">List name</label>
            <input
              id="wishlist-new-column"
              class="wishlist-add-column-input"
              type="text"
              name="title"
              placeholder="e.g. Summer BBQ"
              maxlength="80"
              required
              autocomplete="off"
              spellcheck="false"
              enterkeyhint="done"
            />
            <button type="submit" class="btn-primary icon-start wishlist-add-column-btn">Add list</button>
          </form>
        </section>
      </div>
    </div>
  `;
}

export function WishlistColumnsBodyString(board: WishlistBoard): string {
  return htmlString(WishlistColumnsBodyHtml(board));
}

export function WishlistBoardString(board: WishlistBoard): string {
  return htmlString(WishlistBoardHtml(board));
}

export function liveWishlistBoardPatch(board: WishlistBoard): LivePatch {
  return {
    topic: "wishlist.board",
    html: WishlistColumnsBodyString(board),
    mode: "outer",
  };
}

export function wishlistBoardSsePatch(board: WishlistBoard) {
  return { html: WishlistColumnsBodyString(board), mode: "outer" as const };
}
