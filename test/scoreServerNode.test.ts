import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { scoreServer } from "../src/features/scoreServer.ts";
import { ROLE_TOKEN_ISSUER, ROLE_TOKEN_TYPE } from "../template/score-server/src/core/claims.ts";
import type { GameDefinition } from "../template/score-server/src/core/runs.ts";
import { type NodeServerOptions, type RunningServer, startServer } from "../template/score-server/src/node/server.ts";
import { signatureVerifier } from "../template/score-server/src/roleKeys.ts";

const WORLD_ID = "4242";
const WORLD_ADDRESS = "lantern-garden";
const ORIGIN = `https://${WORLD_ADDRESS}.worldspace.host`;
const KEY_ID = "test-key";
const BOUNDS = { maxScorePerRun: 50, maxRunsPerMinute: 10, maxGainPerDay: 500 };
const GAMES: Record<string, GameDefinition> = {
  // scored by the server alone: one point per input
  stack: { bounds: BOUNDS, ranking: "best", replay: (_seed, inputs) => inputs.length },
  sprint: { bounds: BOUNDS, ranking: "total" },
};

type Body = Record<string, unknown>;
type Signer = (subject: string, nonce: string, audience?: string) => Promise<string>;

async function localSigner(): Promise<{ sign: Signer; verifySignature: NodeServerOptions["verifySignature"] }> {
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

describe("the Node score server, over real HTTP", () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "score-server-"));
  let signer: Awaited<ReturnType<typeof localSigner>>;
  let server: RunningServer;

  const start = async (): Promise<RunningServer> =>
    startServer({
      worldId: WORLD_ID,
      worldAddress: WORLD_ADDRESS,
      games: GAMES,
      verifySignature: signer.verifySignature,
      dataDir,
      port: 0,
    });
  const post = async (route: string, body: Body): Promise<{ status: number; body: Body; origin: string | null }> => {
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
  };
  const nonce = async (): Promise<string> => String((await post("/nonce", {})).body.nonce);
  const tokenFor = async (subject: string): Promise<string> => signer.sign(subject, await nonce());

  before(async () => {
    signer = await localSigner();
    server = await start();
  });
  after(async () => {
    await server.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it("answers a preflight for the world's own address only", async () => {
    const response = await fetch(`${server.url}/run`, { method: "OPTIONS", headers: { Origin: ORIGIN } });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("access-control-allow-origin"), ORIGIN);
  });

  it("scores a replayed run itself and keys it by the token's subject, whatever the body claims", async () => {
    const token = await tokenFor("account-anna");
    const run = { token, game: "stack", runId: "run-1", score: 50, seed: "s", inputs: [1, 2, 3, 4], name: "Anna" };
    const answer = await post("/run", { ...run, sub: "account-ben", player: "account-ben" });
    assert.deepEqual(answer.body, { score: 4, best: 4, total: 4, rank: 1, duplicate: false });
    assert.equal(answer.origin, ORIGIN);
    const board = await post("/board", { token: await tokenFor("account-ben"), game: "stack" });
    assert.deepEqual(board.body, { rows: [{ rank: 1, name: "Anna", score: 4, mine: false }], mine: { rank: null, score: null } });
  });

  it("refuses the same token twice, and a token for another world", async () => {
    const token = await tokenFor("account-anna");
    assert.equal((await post("/load", { token, slot: "progress" })).status, 200);
    const again = await post("/load", { token, slot: "progress" });
    assert.deepEqual([again.status, again.body.refused], [401, "nonce-unknown"]);
    const elsewhere = await post("/load", {
      token: await signer.sign("account-anna", await nonce(), "sq-world:9999"),
      slot: "progress",
    });
    assert.deepEqual([elsewhere.status, elsewhere.body.refused], [401, "token-wrong-world"]);
  });

  it("keeps runs, boards and saves through a restart, without counting a run twice or taking an old nonce", async () => {
    const first = await post("/run", { token: await tokenFor("account-cleo"), game: "sprint", runId: "run-7", score: 30 });
    assert.equal(first.body.total, 30);
    assert.equal(
      (await post("/save", { token: await tokenFor("account-cleo"), slot: "progress", data: '{"level":3}' })).status,
      200,
    );
    const issuedBefore = await nonce();
    await server.close();
    server = await start();
    const retried = await post("/run", { token: await tokenFor("account-cleo"), game: "sprint", runId: "run-7", score: 30 });
    assert.deepEqual([retried.body.total, retried.body.duplicate, retried.body.rank], [30, true, 1]);
    const stale = await post("/load", { token: await signer.sign("account-cleo", issuedBefore), slot: "progress" });
    assert.equal(stale.body.refused, "nonce-unknown");
    assert.deepEqual((await post("/load", { token: await tokenFor("account-cleo"), slot: "progress" })).body, {
      data: '{"level":3}',
    });
  });

  it("refuses a save too large for a slot and a body too large to read, each with its reason", async () => {
    const tooBig = await post("/save", { token: await tokenFor("account-anna"), slot: "progress", data: "x".repeat(65 * 1024) });
    assert.deepEqual([tooBig.status, tooBig.body.refused], [413, "save-too-large"]);
    const huge = await post("/save", { token: "t", slot: "progress", data: "x".repeat(200 * 1024) });
    assert.deepEqual([huge.status, huge.body.refused], [413, "too-large"]);
    assert.equal(typeof huge.body.detail, "string");
  });

  it("serves the kit's page helper end to end, with the app's token made for each nonce", async () => {
    const scene = {
      localUser: { uid: "uid-dev", id: "5", name: "Dev", isLocal: true },
      GetRoleToken: async (forNonce?: string) => ({
        token: await signer.sign("account-dev", forNonce ?? ""),
        role: "visitor" as const,
        staff: false,
        expiresAt: "",
      }),
    };
    const page = scoreServer(scene, { url: server.url, tell: assert.fail });
    const run = await page.submitRun({ game: "stack", runId: "run-a", seed: "s", inputs: [0, 0, 0, 0, 0, 0] });
    assert.deepEqual(run, { ok: true, value: { score: 6, best: 6, total: 6, rank: 1, duplicate: false } });
    page.save("progress", { level: 9 });
    await page.flushSaves();
    assert.deepEqual(await page.loadSave("progress"), { ok: true, value: { level: 9 } });
    const board = await page.readBoard("stack", { limit: 1 });
    assert.deepEqual(board.ok && board.value, {
      rows: [{ rank: 1, name: "Dev", score: 6, mine: true }],
      mine: { rank: 1, score: 6 },
    });
  });
});
