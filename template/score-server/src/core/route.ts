import type { Identity } from "./claims.ts";
import type { Refused } from "./refusals.ts";

export type Answer = Refused | Record<string, unknown>;
export type Route = (body: unknown, headers: Headers) => Promise<Answer>;
// the player behind a role token, spending its nonce
export type Identify = (token: string) => Promise<Identity | Refused>;

export const definedAs = <Definition>(table: Readonly<Record<string, Definition>>, name: string): Definition | undefined =>
  Object.hasOwn(table, name) ? table[name] : undefined;
