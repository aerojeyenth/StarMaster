import type { Context } from "hono";
import type { PageModule } from "@/app/page-module";
import { getWishlistBoard, type WishlistBoard } from "@/db/queries";
import type { AppVariables } from "@/lib/auth";
import { type AuthUser, isRegisteredUser } from "@/lib/auth";
import { metaDescription } from "@/lib/html";
import { WishlistPage } from "./page";

type WishlistData = {
  board: WishlistBoard | null;
  user: AuthUser | null;
  nonce: string;
};

export const wishlistModule: PageModule<WishlistData> = {
  loader: (c: Context<{ Variables: AppVariables }>) => {
    const user = c.get("user");
    const registered = isRegisteredUser(user) ? user : null;
    return {
      board: registered ? getWishlistBoard(registered.id) : null,
      user: registered,
      nonce: c.get("secureHeadersNonce") ?? "",
    };
  },
  meta: () => ({
    title: "Wishlist",
    description: metaDescription(
      "Organize products on a Trello-style wishlist board — birthdays, holidays, and more.",
    ),
    withSidebar: false,
    liveProfile: "wishlist",
    pageStyles: ["wishlist"],
  }),
  Page: (data) => WishlistPage(data.board, data.user, data.nonce),
};
