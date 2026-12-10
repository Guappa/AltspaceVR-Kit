import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { ROLE_TOKEN_ISSUER, ROLE_TOKEN_TYPE } from "../../template/score-server/src/core/claims.ts";
import type { NodeServerOptions, RunningServer } from "../../template/score-server/src/node/server.ts";
import { signatureVerifier } from "../../template/score-server/src/roleKeys.ts";

export const WORLD_ID = "4242";
export const ORIGIN = "https://lantern-garden.example";
export const NONCE_SECRET = "a-test-secret-of-at-least-32-characters";
const KEY_ID = "test-key";

export type Body = Record<string, unknown>;
export type Signer = (subject: string, nonce: string, audience?: string) => Promise<string>;
export interface Posted {
  status: number;
  body: Body;
  origin: string | null;
}

// A key pair standing in for SideQuest's, so a test signs role tokens the server checks as it would the real ones.
export async function localSigner(): Promise<{ sign: Signer; verifySignature: NodeServerOptions["verifySignature"] }> {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: KEY_ID, alg: "ES256" };
  const sign: Signer = (subject, nonce, audience = `sq-world:${WORLD_ID}`) =>
    new SignJWT({ role: "visitor", staff: false, nonce })
      .setProtectedHeader({ alg: "ES256", typ: ROLE_TOKEN_TYPE, kid: KEY_ID })
      .setIssuer(ROLE_TOKEN_ISSUER)
      .setAudience(audience)
      .setSubject(subject)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
  return { sign, verifySignature: signatureVerifier(createLocalJWKSet({ keys: [jwk] })) };
}

export async function postTo(server: RunningServer, route: string, body: Body): Promise<Posted> {
  const response = await fetch(`${server.url}${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify(body),
  });
  return {
    status: response.status,
    body: (await response.json()) as Body,
    origin: response.headers.get("access-control-allow-origin"),
  };
}

// a token for the subject, made for a fresh nonce from the server, as the page helper gets one
export async function tokenFrom(server: RunningServer, sign: Signer, subject: string): Promise<string> {
  return sign(subject, String((await postTo(server, "/nonce", {})).body.nonce));
}

// what the app's GetRoleToken does for a page, signing for the subject with the nonce the page passes
export const appScene = (sign: Signer, subject: string, name: string): Pick<BS.Scene, "GetRoleToken" | "localUser"> => ({
  localUser: { uid: `uid-${subject}`, id: "5", name, isLocal: true },
  GetRoleToken: async (forNonce?: string) => ({
    token: await sign(subject, forNonce ?? ""),
    role: "visitor",
    staff: false,
    expiresAt: "",
  }),
});
