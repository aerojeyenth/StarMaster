const Sortable = globalThis.Sortable;
const instances = new WeakMap();

function listMeta(listEl) {
  const columnId = Number(listEl.dataset.wishlistColumnId);
  return { columnId };
}

function resolveIndex(evt, toList, card) {
  if (typeof evt.newIndex === "number" && evt.newIndex >= 0) return evt.newIndex;
  const cards = [...toList.querySelectorAll(".wishlist-card[data-product-slug]")];
  const idx = cards.indexOf(card);
  return idx >= 0 ? idx : 0;
}

function mountList(listEl) {
  const boardEl = listEl.closest("#wishlist-board");
  if (!boardEl || !(listEl instanceof HTMLElement)) return;

  const prev = instances.get(listEl);
  if (prev) prev.destroy();

  const sortable = Sortable.create(listEl, {
    group: { name: "wishlist", pull: true, put: true },
    animation: 150,
    draggable: ".wishlist-card",
    handle: ".wishlist-card-drag-handle",
    filter: ".wishlist-card-remove, .wishlist-card-remove *",
    preventOnFilter: true,
    ghostClass: "wishlist-card--dragging",
    emptyInsertThreshold: 24,
    onEnd(evt) {
      const card = evt.item;
      const slug = card.dataset.productSlug;
      const toList = evt.to;
      const { columnId } = listMeta(toList);
      if (!slug || !Number.isFinite(columnId)) return;

      const index = resolveIndex(evt, toList, card);
      if (evt.from === evt.to && evt.oldIndex === index) return;

      boardEl.dispatchEvent(
        new CustomEvent("wishlist-move", {
          bubbles: true,
          detail: { productSlug: slug, columnId, position: index },
        }),
      );
    },
  });

  instances.set(listEl, sortable);
}

function mount(boardEl) {
  if (!boardEl) return;
  const lists = boardEl.querySelectorAll(".wishlist-column-list[data-wishlist-column-id]");
  for (const list of lists) {
    mountList(list);
  }
}

/** Clear the add form, scroll the board to show it fully, and refocus the input. */
function afterAddColumn(form) {
  if (!(form instanceof HTMLFormElement)) return;

  form.reset();

  const board = form.closest("#wishlist-board");
  const columns = form.closest(".wishlist-columns");
  const input = document.getElementById("wishlist-new-column");

  const addColumn = form.closest(".wishlist-column--add");

  const reveal = () => {
    if (board instanceof HTMLElement && board.scrollWidth > board.clientWidth + 1) {
      board.scrollLeft = board.scrollWidth;
    }
    if (addColumn instanceof HTMLElement) {
      addColumn.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    input?.focus({ preventScroll: true });
  };

  reveal();

  if (!(columns instanceof HTMLElement)) return;

  // Live SSE may replace columns just after the POST resolves; re-scroll then.
  const observer = new MutationObserver(() => {
    observer.disconnect();
    requestAnimationFrame(reveal);
  });
  observer.observe(columns, { childList: true, subtree: true });
  setTimeout(() => {
    observer.disconnect();
    reveal();
  }, 300);
}

export const WishlistBoard = { mount, mountList, afterAddColumn };
globalThis.WishlistBoard = WishlistBoard;
