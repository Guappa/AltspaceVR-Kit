import { packHoldings } from "../kit/math/items/holdings.ts";
import { bearerMatches, usableAdminSecret } from "./access.ts";
import { type ItemDefinitions, serveItems } from "./items.ts";
import type { ItemStore } from "./itemStore.ts";
import { isRefused, refuse } from "./refusals.ts";
import { readForgetRequest, readItemsRequest } from "./requests.ts";
import { definedAs, type Identify, type Route } from "./route.ts";

export interface ItemRoutesSetup {
  items: ItemDefinitions;
  store: ItemStore;
  // from the host's environment; without one nobody's items can be dropped by a call
  adminSecret: string | undefined;
  now(): number;
}

// A page names actions, never items or counts: the server works out what each leads to from what it holds itself.
export function itemRoutes({ items, store, adminSecret, now }: ItemRoutesSetup, who: Identify): Record<string, Route> {
  return {
    "/items": async (body) => {
      const request = readItemsRequest(body);
      if (isRefused(request)) return request;
      const kept = definedAs(items, request.items);
      if (!kept) return refuse("unknown-items");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const { player } = identity;
      const owner = identity.role === "owner";
      const at = now();
      const served = serveItems({ name: request.items, kept, store }, { ...request, player, owner }, at);
      return { held: packHoldings(served.held), turnedDown: served.turnedDown, account: player, owner, now: at };
    },
    "/items/forget": async (body, headers) => {
      if (!usableAdminSecret(adminSecret)) return refuse("admin-unset");
      if (!(await bearerMatches(headers.get("authorization"), adminSecret))) return refuse("admin-refused");
      const request = readForgetRequest(body);
      return isRefused(request) ? request : { forgotten: store.forget(request.account, request.items) };
    },
  };
}
