/**
 * CSS custom properties for icons live in `public/styles.css` (`--icon-*`).
 * Set `--icon-start` / `--icon-end` / `--icon` on elements with `.icon-start`,
 * `.icon-end`, or `.icon` classes.
 */
export const ICON_TOKENS = {
  cart: "var(--icon-cart)",
  search: "var(--icon-search)",
  menu: "var(--icon-menu)",
  orders: "var(--icon-orders)",
  wishlist: "var(--icon-wishlist)",
  wishlistSolid: "var(--icon-wishlist-solid)",
  user: "var(--icon-user)",
  sun: "var(--icon-sun)",
  moon: "var(--icon-moon)",
  caret: "var(--icon-caret)",
  home: "var(--icon-home)",
  check: "var(--icon-check)",
  gripVertical: "var(--icon-grip-vertical)",
  plus: "var(--icon-plus)",
  trash: "var(--icon-trash)",
  close: "var(--icon-close)",
} as const;
