import type { SecureHeadersVariables } from "hono/secure-headers";
import type { User } from "@/db/queries";

export type AuthUser = User;

export type AppVariables = SecureHeadersVariables & {
  user: AuthUser | null;
  tabId: string;
  pageInstanceId: string;
};
