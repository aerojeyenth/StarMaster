const Sortable = globalThis.Sortable;
const instances = new WeakMap();

/** True while a card is being dragged. */
let dragging = false;
/** @type {ReturnType<typeof setTimeout> | null} */
let morphGuardTimer = null;

const IGNORE_MORPH_ATTR = "data-ignore-morph";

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

function boardScrollContainer(boardEl) {
  if (!(boardEl instanceof HTMLElement)) return true;
  return boardEl.scrollWidth > boardEl.clientWidth + 1 ? boardEl : true;
}

/** Keep column count badges in sync after Sortable moves a card (no SSE needed). */
function refreshColumnCounts(boardEl) {
  if (!(boardEl instanceof HTMLElement)) return;
  for (const col of boardEl.querySelectorAll(".wishlist-column")) {
    const list = col.querySelector(".wishlist-column-list");
    if (!(list instanceof HTMLElement)) continue;
    const count = list.querySelectorAll(".wishlist-card[data-product-slug]").length;
    const badge = col.querySelector(".wishlist-column-count");
    if (!(badge instanceof HTMLElement)) continue;
    badge.textContent = String(count);
    badge.setAttribute("aria-label", `${count} items`);
  }
}

function clearMorphGuardTimer() {
  if (morphGuardTimer != null) {
    clearTimeout(morphGuardTimer);
    morphGuardTimer = null;
  }
}

function releaseMorphGuard(boardEl) {
  clearMorphGuardTimer();
  if (boardEl instanceof HTMLElement) {
    boardEl.removeAttribute(IGNORE_MORPH_ATTR);
  }
}

/**
 * Datastar outer-patches use idiomorph. Setting data-ignore-morph on the board
 * makes Kn() skip morphs under that ancestor — blocks the move echo without
 * fighting the DOM after Sortable already reordered cards.
 */
function startMorphGuard(boardEl, durationMs) {
  if (!(boardEl instanceof HTMLElement)) return;
  clearMorphGuardTimer();
  boardEl.setAttribute(IGNORE_MORPH_ATTR, "");
  refreshColumnCounts(boardEl);

  morphGuardTimer = setTimeout(() => {
    morphGuardTimer = null;
    if (!dragging) {
      boardEl.removeAttribute(IGNORE_MORPH_ATTR);
    }
  }, durationMs);
}

/** Forms (remove/rename/add/delete) need SSE morphs — drop the echo guard first. */
function ensureBoardGuards(boardEl) {
  if (!(boardEl instanceof HTMLElement) || boardEl.dataset.wishlistGuards === "1") return;
  boardEl.dataset.wishlistGuards = "1";
  boardEl.addEventListener(
    "submit",
    () => {
      releaseMorphGuard(boardEl);
    },
    true,
  );
}

function mountList(listEl) {
  const boardEl = listEl.closest("#wishlist-board");
  if (!boardEl || !(listEl instanceof HTMLElement)) return;

  ensureBoardGuards(boardEl);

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
    chosenClass: "wishlist-card--chosen",
    dragClass: "wishlist-card--drag-fallback",
    emptyInsertThreshold: 24,
    delay: 120,
    delayOnTouchOnly: true,
    touchStartThreshold: 5,
    scroll: boardScrollContainer(boardEl),
    bubbleScroll: true,
    forceAutoScrollFallback: true,
    onStart() {
      dragging = true;
      startMorphGuard(boardEl, 30_000);
    },
    onEnd(evt) {
      dragging = false;

      const card = evt.item;
      const slug = card.dataset.productSlug;
      const toList = evt.to;
      const { columnId } = listMeta(toList);

      // Hold local DOM through the move POST + wishlist.board SSE echo.
      startMorphGuard(boardEl, 800);

      if (!slug || !Number.isFinite(columnId)) return;

      const index = resolveIndex(evt, toList, card);
      if (evt.from === evt.to && evt.oldIndex === index) {
        releaseMorphGuard(boardEl);
        return;
      }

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
  if (board instanceof HTMLElement) releaseMorphGuard(board);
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

export const WishlistBoard = {
  mount,
  mountList,
  afterAddColumn,
  get dragging() {
    return dragging;
  },
};
globalThis.WishlistBoard = WishlistBoard;
