import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from "jose";
import { CLOCK_SKEW_SECONDS, ROLE_TOKEN_KEYS, ROLE_TOKEN_TYPE } from "./core/claims.ts";

// SideQuest's published keys; jose caches them and fetches again when a token names a key it hasn't seen.
export const sideQuestKeys = (): JWTVerifyGetKey => createRemoteJWKSet(new URL(ROLE_TOKEN_KEYS));

// The signature, algorithm and token type; the issuer, world, expiry, start and nonce are checked in core/claims.ts.
export function signatureVerifier(keys: JWTVerifyGetKey): (token: string) => Promise<unknown> {
  return async (token) =>
    (await jwtVerify(token, keys, { algorithms: ["ES256"], typ: ROLE_TOKEN_TYPE, clockTolerance: CLOCK_SKEW_SECONDS })).payload;
}
