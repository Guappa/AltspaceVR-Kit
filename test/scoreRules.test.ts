import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type BoardEntry, placeOnBoard, rankOf } from "../template/score-server/src/core/board.ts";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { identify, ROLE_TOKEN_ISSUER, ROLE_TOKEN_TYPE, type TokenChecks } from "../template/score-server/src/core/claims.ts";
import { declaredLengthRefusal } from "../template/score-server/src/core/keeper.ts";
import { NONCE_LIFE_MS, nonceBook, RUN_LIFE_MS, type SpentNonces } from "../template/score-server/src/core/nonces.ts";
import { exactOrigin } from "../template/score-server/src/core/origin.ts";
import { boardName, readRunRequest, readSaveRequest, SAVE_CAP_BYTES } from "../template/score-server/src/core/requests.ts";
import { countRun, emptyRecord, type GameDefinition, type PlayerRecord } from "../template/score-server/src/core/runs.ts";
import { signatureVerifier } from "../template/score-server/src/roleKeys.ts";

const NOW = Date.UTC(2026, 11, 10, 12);
const SECRET = "a-test-secret-of-at-least-32-characters";

function spentInMemory(): SpentNonces {
  const spentUntil = new Map<string, number>();
  return {
    markSpent(nonce, until, now) {
      if ((spentUntil.get(nonce) ?? 0) > now) return false;
      spentUntil.set(nonce, until);
      return true;
    },
  };
}
const TAKES_SCORE: GameDefinition = {
  bounds: { maxScorePerRun: 100, maxRunsPerMinute: 3, maxGainPerDay: 250 },
  ranking: "best",
};
// a replayed game whose score is the number of inputs equal to the seed's length
const REPLAYED: GameDefinition = {
  ...TAKES_SCORE,
  replay: (seed, inputs) => inputs.filter((input) => input === seed.length).length,
};

function counted(definition: GameDefinition, record: PlayerRecord, runId: string, score?: number, at = NOW): PlayerRecord {
  const outcome = countRun(definition, record, { runId, score }, at);
  assert.ok(!("refused" in outcome), `refused ${JSON.stringify(outcome)}`);
  return outcome.record;
}

describe("a run's bounds", () => {
  it("refuses a score no run can make: negative, fractional or past the most per run", () => {
    for (const score of [-1, 2.5, 101])
      assert.deepEqual(countRun(TAKES_SCORE, emptyRecord("Anna"), { runId: "run-1", score }, NOW), {
        refused: "score-out-of-bounds",
      });
  });

  it("refuses runs faster than the game allows a minute, and takes them again once the minute has passed", () => {
    let record = emptyRecord("Anna");
    for (const runId of ["run-1", "run-2", "run-3"]) record = counted(TAKES_SCORE, record, runId, 1);
    assert.deepEqual(countRun(TAKES_SCORE, record, { runId: "run-4", score: 1 }, NOW + 1_000), { refused: "too-many-runs" });
    assert.equal(counted(TAKES_SCORE, record, "run-4", 1, NOW + 60_000).total, 4);
  });

  it("refuses an impossible jump past the gain of the last 24 hours, midnight or not, and frees it hour by hour", () => {
    const lateEvening = Date.UTC(2026, 11, 10, 23, 30);
    const record = counted(TAKES_SCORE, emptyRecord("Anna"), "run-1", 100, lateEvening);
    const nearly = counted(TAKES_SCORE, record, "run-2", 100, lateEvening + 60_000);
    const afterMidnight = Date.UTC(2026, 11, 11, 0, 30);
    assert.deepEqual(countRun(TAKES_SCORE, nearly, { runId: "run-3", score: 51 }, afterMidnight), {
      refused: "daily-gain-exceeded",
    });
    const nextEvening = Date.UTC(2026, 11, 11, 23, 30);
    assert.equal(counted(TAKES_SCORE, nearly, "run-3", 51, nextEvening).total, 251);
  });

  it("counts a run id once: a retry answers the first score and changes nothing", () => {
    const record = counted(TAKES_SCORE, emptyRecord("Anna"), "run-1", 40);
    const retry = countRun(TAKES_SCORE, record, { runId: "run-1", score: 90 }, NOW + 5_000);
    assert.deepEqual(retry, { score: 40, duplicate: true, record });
  });
});

describe("a replayed game", () => {
  it("takes the server's own score over the one the page sends", () => {
    const outcome = countRun(
      REPLAYED,
      emptyRecord("Anna"),
      { runId: "run-1", score: 100, seed: "abc", inputs: [3, 3, 1, 3] },
      NOW,
    );
    assert.ok(!("refused" in outcome));
    assert.deepEqual([outcome.score, outcome.record.best], [3, 3]);
  });

  it("refuses a run that carries no seed and inputs to replay", () => {
    assert.deepEqual(countRun(REPLAYED, emptyRecord("Anna"), { runId: "run-1", score: 100 }, NOW), {
      refused: "replay-needs-inputs",
    });
  });
});

describe("the board", () => {
  const entry = (player: string, score: number, reachedAt: number): BoardEntry => ({ player, name: player, score, reachedAt });

  it("ranks higher scores first, an equal score by who reached it first, and keeps one row per player", () => {
    let board: BoardEntry[] = [];
    for (const placed of [entry("ben", 20, 2), entry("anna", 30, 3), entry("cleo", 20, 1), entry("dev", 20, 1)])
      board = placeOnBoard(board, placed);
    board = placeOnBoard(board, entry("ben", 35, 4));
    assert.deepEqual(
      board.map((row) => row.player),
      ["ben", "anna", "cleo", "dev"],
    );
    assert.equal(rankOf(board, "cleo"), 3);
  });

  it("keeps only the top rows, and a player who fell off has no rank", () => {
    const board = placeOnBoard(placeOnBoard([entry("anna", 5, 1)], entry("ben", 9, 2), 1), entry("cleo", 1, 3), 1);
    assert.deepEqual([rankOf(board, "ben"), rankOf(board, "anna"), rankOf(board, "cleo")], [1, null, null]);
  });
});

describe("requests", () => {
  it("keeps a board name to what shows as text: no control characters, line breaks or bidi overrides", () => {
    assert.equal(boardName("  An\u202Ena\u0000\n\u2066Ben\u2069  "), "AnnaBen");
    assert.equal(boardName("x".repeat(40)).length, 32);
    const run = readRunRequest({ token: "t", game: "g", runId: "run-1", name: "\u202Eevil" });
    assert.equal("name" in run && run.name, "evil");
  });

  it("turns a Worker's body away by its declared length: none at all, or past what the server reads", () => {
    const post = (headers: Record<string, string>): Request =>
      new Request("https://scores.test/save", { method: "POST", headers });
    assert.deepEqual(declaredLengthRefusal(post({})), { refused: "length-required" });
    assert.deepEqual(declaredLengthRefusal(post({ "content-length": String(1024 * 1024) })), { refused: "too-large" });
    assert.equal(declaredLengthRefusal(post({ "content-length": "200" })), null);
  });

  it("refuses a save past the cap per slot", () => {
    const at = (bytes: number): unknown => ({ token: "t", slot: "progress", data: "x".repeat(bytes) });
    assert.equal("refused" in readSaveRequest(at(SAVE_CAP_BYTES)), false);
    assert.deepEqual(readSaveRequest(at(SAVE_CAP_BYTES + 1)), { refused: "save-too-large" });
  });

  it("names the field a malformed run gets wrong", () => {
    assert.deepEqual(readRunRequest({ token: "t", game: "g", runId: "has spaces" }), { refused: "bad-request", field: "runId" });
    assert.deepEqual(readRunRequest({ game: "g", runId: "run-1" }), { refused: "bad-request", field: "token" });
  });
});

describe("the role token", () => {
  const WORLD = "4242";
  const claims = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    iss: ROLE_TOKEN_ISSUER,
    aud: `sq-world:${WORLD}`,
    sub: "account-anna",
    role: "visitor",
    staff: false,
    nonce: "n1",
    exp: NOW / 1000 + 300,
    ...overrides,
  });
  const checksFor = (
    payload: Record<string, unknown>,
    spendNonce: TokenChecks["spendNonce"] = async () => true,
  ): TokenChecks => ({
    worldId: WORLD,
    verifySignature: async () => payload,
    spendNonce,
    nowSeconds: () => NOW / 1000,
  });

  it("names the player by the token's subject", async () => {
    assert.deepEqual(await identify("token", checksFor(claims())), { player: "account-anna", role: "visitor", staff: false });
  });

  it("refuses a token for another world, an expired one and a forged one", async () => {
    assert.deepEqual(await identify("token", checksFor(claims({ aud: "sq-world:9999" }))), { refused: "token-wrong-world" });
    assert.deepEqual(await identify("token", checksFor(claims({ exp: NOW / 1000 - 1 }))), { refused: "token-expired" });
    const forged = { ...checksFor(claims()), verifySignature: () => Promise.reject(new Error("signature verification failed")) };
    assert.deepEqual(await identify("token", forged), { refused: "token-invalid" });
  });

  it("refuses a token not yet valid past a minute's clock skew, and takes one within it", async () => {
    assert.deepEqual(await identify("token", checksFor(claims({ nbf: NOW / 1000 + 300 }))), { refused: "token-invalid" });
    assert.deepEqual(await identify("token", checksFor(claims({ nbf: "soon" }))), { refused: "token-invalid" });
    assert.equal("refused" in (await identify("token", checksFor(claims({ nbf: NOW / 1000 + 10 })))), false);
  });

  it("verifies a signed token whose issuer's clock runs a few seconds ahead of the server's", async () => {
    const { publicKey, privateKey } = await generateKeyPair("ES256");
    const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "ahead", alg: "ES256" }] });
    const ahead = Math.floor(Date.now() / 1000) + 10;
    const token = await new SignJWT({ nonce: "n1" })
      .setProtectedHeader({ alg: "ES256", typ: ROLE_TOKEN_TYPE, kid: "ahead" })
      .setNotBefore(ahead)
      .setIssuedAt(ahead)
      .setExpirationTime(ahead + 300)
      .sign(privateKey);
    assert.equal(((await signatureVerifier(keys)(token)) as { nonce: string }).nonce, "n1");
  });

  it("tells keys it couldn't fetch from a forged token, so the page may try again", async () => {
    const failing = (error: Error): TokenChecks => ({ ...checksFor(claims()), verifySignature: () => Promise.reject(error) });
    assert.deepEqual(await identify("token", failing(new TypeError("fetch failed"))), { refused: "keys-unreachable" });
    const timedOut = Object.assign(new Error("request timed out"), { code: "ERR_JWKS_TIMEOUT" });
    assert.deepEqual(await identify("token", failing(timedOut)), { refused: "keys-unreachable" });
    const badSignature = Object.assign(new Error("signature verification failed"), {
      code: "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
    });
    assert.deepEqual(await identify("token", failing(badSignature)), { refused: "token-invalid" });
  });

  it("spends a nonce once: the same token twice is refused the second time", async () => {
    const book = nonceBook(SECRET, spentInMemory());
    const { nonce } = await book.issue(NOW);
    const checks = checksFor(claims({ nonce }), async (spent) => (await book.spend(spent, NOW + 1_000, NONCE_LIFE_MS)) !== null);
    assert.equal("refused" in (await identify("token", checks)), false);
    assert.deepEqual(await identify("token", checks), { refused: "nonce-unknown" });
  });

  it("refuses a nonce this server never signed, one signed with another secret and one past its life", async () => {
    const book = nonceBook(SECRET, spentInMemory());
    const { nonce } = await book.issue(NOW);
    const [time, seed] = nonce.split("_");
    assert.equal(await book.spend(`${time}_${seed}_${"0".repeat(32)}`, NOW, NONCE_LIFE_MS), null);
    assert.equal(await book.spend("made-up", NOW, NONCE_LIFE_MS), null);
    const elsewhere = await nonceBook(`${SECRET}-other`, spentInMemory()).issue(NOW);
    assert.equal(await book.spend(elsewhere.nonce, NOW, NONCE_LIFE_MS), null);
    assert.equal(await book.spend(nonce, NOW + NONCE_LIFE_MS, NONCE_LIFE_MS), null);
    assert.notEqual(await book.spend(nonce, NOW + NONCE_LIFE_MS, RUN_LIFE_MS), null);
  });

  it("keeps nothing for a nonce it issues, so a flood of asks never turns a real player away", async () => {
    const book = nonceBook(SECRET, spentInMemory());
    for (let asked = 0; asked < 25_000; asked++) await book.issue(NOW);
    const { nonce, seed } = await book.issue(NOW);
    assert.equal((await book.spend(nonce, NOW + 1_000, NONCE_LIFE_MS))?.seed, seed);
  });
});

describe("the score server's world origin", () => {
  it("takes only an exact https origin, or localhost for development", () => {
    assert.equal(exactOrigin("https://my-world.example"), "https://my-world.example");
    assert.equal(exactOrigin("http://localhost:5173"), "http://localhost:5173");
    for (const value of [
      undefined,
      "",
      "my-world.example",
      "https://my-world.example/",
      "https://my-world.example/page",
      "http://my-world.example",
      "HTTPS://My-World.example",
    ]) {
      assert.equal(exactOrigin(value), null, String(value));
    }
  });
});
