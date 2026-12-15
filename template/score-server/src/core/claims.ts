import { isRefused, type Refused, refuse } from "./refusals.ts";

export const ROLE_TOKEN_ISSUER = "https://altvr.app";
export const ROLE_TOKEN_KEYS = "https://altvr.app/sq/v2/worlds/role-token/jwks";
export const ROLE_TOKEN_TYPE = "sq-world-role+jwt";
// SideQuest's clock and the host's may differ by a few seconds, so a token issued just now isn't refused as not yet valid
export const CLOCK_SKEW_SECONDS = 60;

// jose checks expiry with the signature, and names an expired token by this code
const JOSE_EXPIRED = "ERR_JWT_EXPIRED";
// jose's codes for a key set it couldn't fetch or read; fetch itself fails with a TypeError
const JOSE_KEYS_UNREACHABLE: ReadonlySet<unknown> = new Set(["ERR_JWKS_TIMEOUT", "ERR_JWKS_INVALID", "ERR_JOSE_GENERIC"]);
const ROLES = ["owner", "moderator", "staff", "visitor"] as const;

export type Role = (typeof ROLES)[number];

export interface Identity {
  // the player's SideQuest account id, the only name the server keys anything by
  player: string;
  role: Role;
  staff: boolean;
}

export interface TokenChecks {
  worldId: string;
  // checks the signature alone and hands back the claims, or throws
  verifySignature(token: string): Promise<unknown>;
  // true once for a nonce this server issued and hasn't seen used or run out
  spendNonce(nonce: string): Promise<boolean>;
  nowSeconds(): number;
}

const isRole = (value: unknown): value is Role => ROLES.some((role) => role === value);

function signatureRefusal(error: unknown): Refused {
  if (error instanceof TypeError) return refuse("keys-unreachable");
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  if (code === JOSE_EXPIRED) return refuse("token-expired");
  return refuse(JOSE_KEYS_UNREACHABLE.has(code) ? "keys-unreachable" : "token-invalid");
}

function readClaims(payload: unknown, worldId: string, nowSeconds: number): (Identity & { nonce: string }) | Refused {
  if (typeof payload !== "object" || payload === null) return refuse("token-invalid");
  const claims = payload as Record<string, unknown>;
  const { iss, aud, exp, nbf, sub, role, staff, nonce } = claims;
  if (iss !== ROLE_TOKEN_ISSUER || typeof sub !== "string" || sub === "" || !isRole(role)) return refuse("token-invalid");
  const audiences = Array.isArray(aud) ? aud : [aud];
  if (!audiences.includes(`sq-world:${worldId}`)) return refuse("token-wrong-world");
  if (nbf !== undefined && (typeof nbf !== "number" || nbf - CLOCK_SKEW_SECONDS > nowSeconds)) return refuse("token-invalid");
  if (typeof exp !== "number" || exp <= nowSeconds) return refuse("token-expired");
  if (typeof nonce !== "string") return refuse("nonce-unknown");
  return { player: sub, role, staff: staff === true, nonce };
}

// Who sent a request, from the signed token alone: never from anything else the body says.
export async function identify(token: string, checks: TokenChecks): Promise<Identity | Refused> {
  let payload: unknown;
  try {
    payload = await checks.verifySignature(token);
  } catch (error) {
    return signatureRefusal(error);
  }
  const claims = readClaims(payload, checks.worldId, checks.nowSeconds());
  if (isRefused(claims)) return claims;
  if (!(await checks.spendNonce(claims.nonce))) return refuse("nonce-unknown");
  return { player: claims.player, role: claims.role, staff: claims.staff };
}
