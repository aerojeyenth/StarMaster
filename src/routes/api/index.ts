import { Hono } from "hono";
import type { AppVariables } from "@/lib/auth";
import { authRoutes } from "./auth-routes";
import { cartRoutes } from "./cart";
import { healthRoutes } from "./health";
import { imageRoutes } from "./images";
import { orderRoutes } from "./orders";
import { pageviewRoutes } from "./pageview";
import { searchRoutes } from "./search";
import { wishlistRoutes } from "./wishlist";

export const api = new Hono<{ Variables: AppVariables }>();

api.route("/", healthRoutes);
api.route("/", imageRoutes);
api.route("/", searchRoutes);
api.route("/", pageviewRoutes);
api.route("/", cartRoutes);
api.route("/", authRoutes);
api.route("/", orderRoutes);
api.route("/", wishlistRoutes);
