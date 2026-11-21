import { findUserByTabId, getCartCount, getCollections } from "../db/queries";
import type { AppVariables } from "./auth";
import { isRegisteredUser } from "./auth";

export function pageContext(c: {
  get: {
    (k: "user"): AppVariables["user"];
    (k: "tabId"): AppVariables["tabId"];
    (k: "secureHeadersNonce"): AppVariables["secureHeadersNonce"];
  };
}) {
  const user = c.get("user");
  const tabId = c.get("tabId");
  const cartOwner = isRegisteredUser(user) ? user : tabId ? findUserByTabId(tabId) : null;
  return {
    user: isRegisteredUser(user) ? user : null,
    tabId,
    nonce: c.get("secureHeadersNonce") ?? "",
    cartCount: cartOwner ? getCartCount(cartOwner.id) : 0,
    collections: getCollections(),
    cartOwner,
  };
}

export type PageContext = ReturnType<typeof pageContext>;
