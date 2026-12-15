import { type AccessGrant, type AccessLists, bearerMatches, grantOf, namedInSource, usableAdminSecret } from "./access.ts";
import type { AccessStore } from "./accessStore.ts";
import { isRefused, refuse } from "./refusals.ts";
import { readAccessChange, readAccessRequest } from "./requests.ts";
import { definedAs, type Identify, type Route } from "./route.ts";

export interface AccessSetup {
  lists: AccessLists;
  store: AccessStore;
  // from the host's environment; without one the admin route takes no changes
  adminSecret: string | undefined;
  now(): number;
}

// /access answers only for the token's player; /access/admin trusts nothing but the host's secret.
export function accessRoutes(setup: AccessSetup, who: Identify): Record<string, Route> {
  const { lists, store, adminSecret, now } = setup;
  return {
    "/access": async (body) => {
      const request = readAccessRequest(body);
      if (isRefused(request)) return request;
      if (request.list !== undefined && !definedAs(lists, request.list)) return refuse("unknown-list");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const at = now();
      const held = store.grants(identity.player, at);
      if (request.list !== undefined) {
        const grant = grantOf(lists[request.list]!, identity, definedAs(held, request.list) ?? null);
        return { list: request.list, allowed: grant !== null, until: grant?.until ?? null };
      }
      const on: Record<string, AccessGrant> = {};
      for (const [name, list] of Object.entries(lists)) {
        const grant = grantOf(list, identity, definedAs(held, name) ?? null);
        if (grant) on[name] = grant;
      }
      return { lists: on, now: at };
    },
    "/access/admin": async (body, headers) => {
      if (!usableAdminSecret(adminSecret)) return refuse("admin-unset");
      if (!(await bearerMatches(headers.get("authorization"), adminSecret))) return refuse("admin-refused");
      const change = readAccessChange(body);
      if (isRefused(change)) return change;
      const list = definedAs(lists, change.list);
      if (!list) return refuse("unknown-list");
      if (namedInSource(list, change.account)) {
        if (change.action === "remove") return refuse("listed-in-source");
        const first = change.eventId === null || store.remember(change.eventId, now());
        return { list: change.list, account: change.account, listed: true, until: null, duplicate: !first };
      }
      const at = now();
      const applied = store.change(change, at);
      const grant = store.grant(change.list, change.account, at);
      return { list: change.list, account: change.account, listed: grant !== null, until: grant?.until ?? null, duplicate: !applied };
    },
  };
}
