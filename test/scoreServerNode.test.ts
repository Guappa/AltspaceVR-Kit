import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { dropAndMergeGame } from "../src/features/dropAndMerge/game.ts";
import { scoreServer } from "../src/features/scoreServer.ts";
import { ROLE_TOKEN_ISSUER, ROLE_TOKEN_TYPE } from "../template/score-server/src/core/claims.ts";
import type { GameDefinition } from "../template/score-server/src/core/runs.ts";
import { DROP_AND_MERGE_RULES, GAMES as TEMPLATE_GAMES } from "../template/score-server/src/games.ts";
import { addressLimiter } from "../template/score-server/src/node/addressLimit.ts";
import {
  type NodeLimits,
  type NodeServerOptions,
  type RunningServer,
  startServer,
} from "../template/score-server/src/node/server.ts";
import { signatureVerifier } from "../template/score-server/src/roleKeys.ts";

const WORLD_ID = "4242";
const WORLD_ADDRESS = "lantern-garden";
const ORIGIN = `https://${WORLD_ADDRESS}.worldspace.host`;
const KEY_ID = "test-key";
const NONCE_SECRET = "a-test-secret-of-at-least-32-characters";
const BOUNDS = { maxScorePerRun: 50, maxRunsPerMinute: 10, maxGainPerDay: 500 };
const GAMES: Record<string, GameDefinition> = {
  // scored by the server alone: one point per input that names the run's seed
  stack: { bounds: BOUNDS, ranking: "best", replay: (seed, inputs) => inputs.filter((input) => input === seed).length },
  sprint: { bounds: BOUNDS, ranking: "total" },
  "drop-and-merge": TEMPLATE_GAMES["drop-and-merge"]!,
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

  const start = async (limits: Partial<NodeLimits> = { burst: 10_000 }): Promise<RunningServer> =>
    startServer({
      worldId: WORLD_ID,
      worldAddress: WORLD_ADDRESS,
      games: GAMES,
      verifySignature: signer.verifySignature,
      dataDir,
      port: 0,
      nonceSecret: NONCE_SECRET,
      limits,
    });
  const post = async (
    route: string,
    body: Body,
    at: RunningServer = server,
  ): Promise<{ status: number; body: Body; origin: string | null }> => {
    const response = await fetch(`${at.url}${route}`, {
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
  const startRun = async (): Promise<{ runId: string; seed: string }> => {
    const { nonce: runId, seed } = (await post("/nonce", {})).body;
    return { runId: String(runId), seed: String(seed) };
  };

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
    const { runId, seed } = await startRun();
    const inputs = [seed, seed, seed, seed, "chosen"];
    const run = { token, game: "stack", runId, score: 50, inputs, name: "Anna" };
    const answer = await post("/run", { ...run, seed: "chosen", sub: "account-ben", player: "account-ben" });
    assert.deepEqual(answer.body, { score: 4, best: 4, total: 4, rank: 1, duplicate: false });
    assert.equal(answer.origin, ORIGIN);
    const board = await post("/board", { token: await tokenFor("account-ben"), game: "stack" });
    assert.deepEqual(board.body, { rows: [{ rank: 1, name: "Anna", score: 4, mine: false }], mine: { rank: null, score: null } });
  });

  it("replays a drop-and-merge run with its own copy of the kit's code to the score the page's game made", async () => {
    const { runId, seed } = await startRun();
    const page = dropAndMergeGame(DROP_AND_MERGE_RULES);
    const state = page.newGame(seed);
    const inputs: [number, number][] = [];
    // drops at alternate sides every half second fill the container until a piece stays above the line
    while (!state.over && state.tick < 60_000) {
      if (state.tick % 30 === 0) {
        const drop = (inputs.length % 2) * DROP_AND_MERGE_RULES.width;
        inputs.push([state.tick, drop]);
        page.applyInput(state, drop);
      }
      page.step(state);
    }
    assert.ok(state.over && state.score > 0, `the run ended at tick ${state.tick} with ${state.score}`);
    const run = { token: await tokenFor("account-dora"), game: "drop-and-merge", runId, score: 1, inputs };
    const answer = await post("/run", run);
    assert.deepEqual([answer.status, answer.body.score], [200, state.score]);
  });

  it("replays only a run the server started, once across every player", async () => {
    const pageMade = { token: await tokenFor("account-ben"), game: "stack", runId: "run-made-up", inputs: ["s"] };
    assert.deepEqual((await post("/run", { ...pageMade, seed: "s" })).body.refused, "run-not-started");
    const { runId, seed } = await startRun();
    const first = await post("/run", { token: await tokenFor("account-ben"), game: "stack", runId, inputs: [seed] });
    assert.equal(first.body.score, 1);
    const borrowed = await post("/run", { token: await tokenFor("account-cleo"), game: "stack", runId, inputs: [seed] });
    assert.deepEqual([borrowed.status, borrowed.body.refused], [422, "run-not-started"]);
    const retried = await post("/run", { token: await tokenFor("account-ben"), game: "stack", runId, inputs: [seed] });
    assert.deepEqual([retried.body.score, retried.body.duplicate], [1, true]);
  });

  it("answers an inherited name as no such game, and a body naming a refusal as the request it is", async () => {
    for (const game of ["constructor", "toString", "__proto__"]) {
      const answer = await post("/run", { token: "t", game, runId: "run-1", score: 1 });
      assert.deepEqual([answer.status, answer.body.refused], [404, "unknown-game"]);
    }
    const posing = await post("/load", { refused: "busy" });
    assert.deepEqual([posing.status, posing.body.refused, posing.body.field], [400, "bad-request", "token"]);
  });

  it("keeps up to 16 slots a player, refuses a new one past them and still overwrites one held", async () => {
    const save = async (slot: string): Promise<{ status: number; body: Body }> =>
      post("/save", { token: await tokenFor("account-slots"), slot, data: "{}" });
    for (let slot = 0; slot < 16; slot++) assert.equal((await save(`slot-${slot}`)).status, 200);
    const past = await save("slot-16");
    assert.deepEqual([past.status, past.body.refused], [422, "too-many-slots"]);
    assert.equal((await save("slot-3")).status, 200);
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

  it("keeps runs, boards and saves through a restart, without counting a run twice or taking a spent nonce, and takes an unspent one issued before it", async () => {
    const first = await post("/run", { token: await tokenFor("account-cleo"), game: "sprint", runId: "run-7", score: 30 });
    assert.equal(first.body.total, 30);
    assert.equal(
      (await post("/save", { token: await tokenFor("account-cleo"), slot: "progress", data: '{"level":3}' })).status,
      200,
    );
    const issuedBefore = await nonce();
    const spentBefore = await tokenFor("account-cleo");
    assert.equal((await post("/load", { token: spentBefore, slot: "progress" })).status, 200);
    await server.close();
    server = await start();
    const retried = await post("/run", { token: await tokenFor("account-cleo"), game: "sprint", runId: "run-7", score: 30 });
    assert.deepEqual([retried.body.total, retried.body.duplicate, retried.body.rank], [30, true, 1]);
    const woken = await post("/load", { token: await signer.sign("account-cleo", issuedBefore), slot: "progress" });
    assert.deepEqual(woken.body, { data: '{"level":3}' });
    const replayed = await post("/load", { token: spentBefore, slot: "progress" });
    assert.deepEqual([replayed.status, replayed.body.refused], [401, "nonce-unknown"]);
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
    const started = await page.startRun();
    assert.ok(started.ok);
    const { runId, seed } = started.value;
    const run = await page.submitRun({ game: "stack", runId, inputs: Array(6).fill(seed) });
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

  it("turns away an address past its burst before reading the body, with its reason", async () => {
    const limited = await start({ burst: 2, perSecond: 0.001 });
    try {
      const statuses = [];
      for (let ask = 0; ask < 3; ask++) statuses.push((await post("/nonce", {}, limited)).status);
      assert.deepEqual(statuses, [200, 200, 429]);
      const refused = await post("/nonce", {}, limited);
      assert.deepEqual([refused.body.refused, refused.origin], ["rate-limited", ORIGIN]);
    } finally {
      await limited.close();
    }
  });

  it("closes a connection whose body arrives too slowly", async () => {
    const slow = await start({ requestTimeoutMs: 600 });
    try {
      const socket = net.connect(Number(new URL(slow.url).port), "localhost");
      socket.write("POST /save HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{");
      const answer = await new Promise<string>((resolve) => {
        let heard = "";
        socket.on("data", (chunk) => (heard += String(chunk)));
        socket.on("close", () => resolve(heard));
      });
      assert.match(answer, /^HTTP\/1\.1 408/);
    } finally {
      await slow.close();
    }
  });
});

describe("the Node host's address limit", () => {
  it("serves a burst, refills over time, and forgets the address heard from longest ago past its cap", () => {
    const allow = addressLimiter({ burst: 2, perSecond: 1, mostAddresses: 1 });
    assert.deepEqual([allow("a", 0), allow("a", 0), allow("a", 0)], [true, true, false]);
    assert.equal(allow("a", 1_000), true);
    assert.equal(allow("a", 1_000), false);
    assert.equal(allow("b", 1_000), true);
    assert.equal(allow("a", 1_000), true);
  });
});
