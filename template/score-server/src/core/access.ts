import type { Identity } from "./claims.ts";
import { MIN_SECRET_LENGTH, sameText } from "./nonces.ts";
import type { AccessList } from "../world/access.ts";

export type AccessLists = Readonly<Record<string, AccessList>>;

export interface AccessGrant {
  // when the place on the list lapses, by the server's clock in ms since the epoch; null for one that doesn't
  until: number | null;
}

export const ACCESS_LIST = /^[A-Za-z0-9_-]{1,40}$/;
const ADMITTED_ROLES: ReadonlySet<unknown> = new Set(["owner", "moderator"]);
const BEARER = /^Bearer (.+)$/;

// What's wrong with the world's access lists, for a host to stop on rather than serve them.
export function accessProblem(lists: AccessLists): string | null {
  for (const [name, list] of Object.entries(lists)) {
    if (!ACCESS_LIST.test(name)) return `access list "${name}" in src/world/access.ts isn't 1 to 40 letters, digits, - or _`;
    if (name in Object.prototype)
      return `access list "${name}" in src/world/access.ts shares its name with a property every object has; rename it`;
    if (list.accounts?.some((account) => typeof account !== "string" || account === ""))
      return `access list "${name}" in src/world/access.ts names an account that isn't a non-empty account id`;
    if (list.roles?.some((role) => !ADMITTED_ROLES.has(role)))
      return `access list "${name}" in src/world/access.ts admits a role other than "owner" or "moderator"`;
  }
  return null;
}

export const namedInSource = (list: AccessList, account: string): boolean => list.accounts?.includes(account) ?? false;

// The player's place on a list: named in the world's source or admitted by role for good, else what the store holds.
export function grantOf(list: AccessList, identity: Identity, held: AccessGrant | null): AccessGrant | null {
  const byRole = list.roles?.some((role) => role === identity.role) ?? false;
  return byRole || namedInSource(list, identity.player) ? { until: null } : held;
}

export const usableAdminSecret = (secret: string | undefined): secret is string =>
  typeof secret === "string" && secret.length >= MIN_SECRET_LENGTH;

const digestHex = async (text: string): Promise<string> =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

// Compares digests rather than the secrets, so neither the time taken nor an early length mismatch tells a caller how close it came.
export async function bearerMatches(authorization: string | null, secret: string): Promise<boolean> {
  const offered = BEARER.exec(authorization ?? "")?.[1] ?? "";
  return sameText(await digestHex(offered), await digestHex(secret));
}
