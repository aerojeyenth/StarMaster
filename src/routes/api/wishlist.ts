import type { Context } from "hono";
import { Hono } from "hono";
import { addToWishlistBtnSsePatch } from "@/components/wishlist/add-to-wishlist-btn";
import { wishlistBoardSsePatch } from "@/components/wishlist/wishlist-board";
import { addToWishlistFeedbackSsePatch } from "@/components/wishlist/wishlist-feedback";
import {
  addWishlistItem,
  createWishlistColumn,
  deleteWishlistColumn,
  getWishlistBoard,
  moveWishlistItem,
  removeWishlistItem,
  renameWishlistColumn,
} from "@/db/queries";
import { type AppVariables, isRegisteredUser, pageStreamKeyFromContext } from "@/lib/auth";
import { liveBus, sseElementPatches, userStreamKey } from "@/lib/datastar";
import { publishWishlistBoardUpdate, publishWishlistProductFeedback } from "@/lib/live-publish";
import { isValidProductSlug } from "@/lib/validate";
import { isDatastarRequest } from "./_shared";

export const wishlistRoutes = new Hono<{ Variables: AppVariables }>();

function registeredUser(c: Context<{ Variables: AppVariables }>) {
  const user = c.get("user");
  return isRegisteredUser(user) ? user : null;
}

/** Card/column actions on `/wishlist` use `@post(…, { contentType: 'form' })`; product toggles use JSON `@post`. */
function isWishlistBoardFormRequest(c: Context): boolean {
  const contentType = c.req.header("Content-Type") ?? "";
  return (
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data")
  );
}

async function respondBoardUpdate(c: Context<{ Variables: AppVariables }>, userId: number) {
  await publishWishlistBoardUpdate(userId);
  if (!liveBus.hasSubscribers(userStreamKey(userId), "wishlist.board")) {
    if (isDatastarRequest(c)) {
      return sseElementPatches(c, [wishlistBoardSsePatch(getWishlistBoard(userId))]);
    }
  }
  return c.body(null, 204);
}

async function respondWishlistProductPage(
  c: Context<{ Variables: AppVariables }>,
  message: string,
  productSlug: string,
  onWishlist: boolean,
) {
  const pageKey = pageStreamKeyFromContext(c);
  if (pageKey && liveBus.hasSubscribers(pageKey, "wishlist.feedback")) {
    await publishWishlistProductFeedback(pageKey, message, productSlug, onWishlist);
    return c.body(null, 204);
  }
  if (isDatastarRequest(c)) {
    return sseElementPatches(c, [
      addToWishlistFeedbackSsePatch(message),
      addToWishlistBtnSsePatch(productSlug, onWishlist),
    ]);
  }
  return null;
}

wishlistRoutes.post("/api/wishlist/add", async (c) => {
  const user = registeredUser(c);
  if (!user) return c.text("Unauthorized", 401);

  const productSlug = String(c.req.query("productSlug") ?? "");
  if (!isValidProductSlug(productSlug)) return c.text("Bad Request", 400);

  const isNew = addWishlistItem(user.id, productSlug);
  const message = isNew ? "Added to wishlist" : "Already on your wishlist";

  await publishWishlistBoardUpdate(user.id);

  const productResponse = await respondWishlistProductPage(c, message, productSlug, true);
  if (productResponse) return productResponse;
  return c.body(null, 204);
});

wishlistRoutes.post("/api/wishlist/move", async (c) => {
  const user = registeredUser(c);
  if (!user) return c.text("Unauthorized", 401);

  const productSlug = String(c.req.query("productSlug") ?? "");
  const columnId = Number(c.req.query("columnId"));
  const position = Number(c.req.query("position"));
  if (
    !isValidProductSlug(productSlug) ||
    !Number.isFinite(columnId) ||
    !Number.isFinite(position)
  ) {
    return c.text("Bad Request", 400);
  }

  if (!moveWishlistItem(user.id, productSlug, columnId, Math.max(0, Math.floor(position)))) {
    return c.text("Bad Request", 400);
  }

  return respondBoardUpdate(c, user.id);
});

wishlistRoutes.post("/api/wishlist/remove", async (c) => {
  const user = registeredUser(c);
  if (!user) return c.text("Unauthorized", 401);

  const body = await c.req.parseBody();
  const productSlug = String(body.productSlug ?? c.req.query("productSlug") ?? "");
  if (!isValidProductSlug(productSlug)) return c.text("Bad Request", 400);

  const removed = removeWishlistItem(user.id, productSlug);
  await publishWishlistBoardUpdate(user.id);

  if (removed && !isWishlistBoardFormRequest(c)) {
    const productResponse = await respondWishlistProductPage(
      c,
      "Removed from wishlist",
      productSlug,
      false,
    );
    if (productResponse) return productResponse;
  }

  return respondBoardUpdate(c, user.id);
});

wishlistRoutes.post("/api/wishlist/columns", async (c) => {
  const user = registeredUser(c);
  if (!user) return c.text("Unauthorized", 401);

  const body = await c.req.parseBody();
  const title = String(body.title ?? "");
  const id = createWishlistColumn(user.id, title);
  if (id == null) return c.text("Bad Request", 400);

  return respondBoardUpdate(c, user.id);
});

wishlistRoutes.post("/api/wishlist/columns/rename", async (c) => {
  const user = registeredUser(c);
  if (!user) return c.text("Unauthorized", 401);

  const body = await c.req.parseBody();
  const columnId = Number(body.columnId);
  const title = String(body.title ?? "");
  if (!Number.isFinite(columnId) || !renameWishlistColumn(user.id, columnId, title)) {
    return c.text("Bad Request", 400);
  }

  return respondBoardUpdate(c, user.id);
});

wishlistRoutes.post("/api/wishlist/columns/delete", async (c) => {
  const user = registeredUser(c);
  if (!user) return c.text("Unauthorized", 401);

  const body = await c.req.parseBody();
  const columnId = Number(body.columnId);
  if (!Number.isFinite(columnId) || !deleteWishlistColumn(user.id, columnId)) {
    return c.text("Bad Request", 400);
  }

  return respondBoardUpdate(c, user.id);
});
