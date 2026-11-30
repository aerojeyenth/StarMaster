import { html } from "hono/html";
import { LoginFormFragment } from "@/components/auth/login-forms";
import { WishlistBoardHtml } from "@/components/wishlist/wishlist-board";
import type { WishlistBoard } from "@/db/queries";
import type { AuthUser } from "@/lib/auth";
import { isRegisteredUser } from "@/lib/auth";
import { staticSrc } from "@/lib/cdn";

export function WishlistPage(board: WishlistBoard | null, user: AuthUser | null, nonce: string) {
  const registered = isRegisteredUser(user);

  return html`
    <div class="wishlist-page">
      <div class="page-heading">
        <h1 id="main-heading" tabindex="-1">Wishlist board</h1>
        <p class="muted">
          <span class="desktop-only">Drag gifts between columns — Christmas, birthdays, or your own lists.</span>
          <span class="mobile-only">Move gifts between lists with the grip handle.</span>
        </p>
      </div>
      ${
        registered && board
          ? html`
            ${WishlistBoardHtml(board)}
            <script nonce="${nonce}" src="${staticSrc("vendor/sortable.min.js")}"></script>
            <script type="module" nonce="${nonce}" src="${staticSrc("wishlist-board.js", "4")}"></script>
          `
          : html`
            <nav id="wishlist-login-cta" class="wishlist-guest panel-inset" aria-label="Sign in">
              <p class="muted">Sign in to save a wishlist and sync it across tabs.</p>
              ${LoginFormFragment()}
            </nav>
          `
      }
    </div>
  `;
}
