import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type BoardEntry, placeOnBoard, rankOf } from "../template/score-server/src/core/board.ts";
import { identify, ROLE_TOKEN_ISSUER, type TokenChecks } from "../template/score-server/src/core/claims.ts";
import { NONCE_LIFE_MS, nonceBook } from "../template/score-server/src/core/nonces.ts";
import { readRunRequest, readSaveRequest, SAVE_CAP_BYTES } from "../template/score-server/src/core/requests.ts";
import { countRun, emptyRecord, type GameDefinition, type PlayerRecord } from "../template/score-server/src/core/runs.ts";

const NOW = Date.UTC(2026, 11, 10, 12);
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

  it("refuses an impossible jump past the day's gain, and starts a fresh day at midnight UTC", () => {
    const record = counted(TAKES_SCORE, emptyRecord("Anna"), "run-1", 100);
    const nearly = counted(TAKES_SCORE, record, "run-2", 100, NOW + 60_000);
    assert.deepEqual(countRun(TAKES_SCORE, nearly, { runId: "run-3", score: 51 }, NOW + 120_000), {
      refused: "daily-gain-exceeded",
    });
    const tomorrow = Date.UTC(2026, 11, 11, 0, 1);
    assert.equal(counted(TAKES_SCORE, nearly, "run-3", 51, tomorrow).gainedToday, 51);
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
  const checksFor = (payload: Record<string, unknown>, spendNonce: TokenChecks["spendNonce"] = () => true): TokenChecks => ({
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

  it("spends a nonce once: the same token twice is refused the second time", async () => {
    const book = nonceBook(() => "n1");
    assert.equal(book.issue(NOW), "n1");
    const checks = checksFor(claims(), (nonce) => book.spend(nonce, NOW + 1_000));
    assert.equal("refused" in (await identify("token", checks)), false);
    assert.deepEqual(await identify("token", checks), { refused: "nonce-unknown" });
  });

  it("refuses a nonce this server never issued or one past its life", () => {
    const book = nonceBook(() => "n1");
    assert.equal(book.spend("made-up", NOW), false);
    book.issue(NOW);
    assert.equal(book.spend("n1", NOW + NONCE_LIFE_MS), false);
  });
});
