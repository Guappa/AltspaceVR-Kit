import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { creditLedger } from "../src/features/creditLedger.ts";
import { serverDeals } from "../src/features/tables/serverDeals.ts";
import { MOST_OPEN_DEALS } from "../template/score-server/src/core/dealStore.ts";
import type { DealDefinition } from "../template/score-server/src/core/deals.ts";
import type { LedgerRules } from "../template/score-server/src/core/ledger.ts";
import { MOST_OPEN_ROUNDS } from "../template/score-server/src/core/ledgerStore.ts";
import { type RunningServer, startServer } from "../template/score-server/src/node/server.ts";
import {
  appScene,
  localSigner,
  NONCE_SECRET,
  ORIGIN,
  postTo,
  type Signer,
  tokenFrom,
  WORLD_ID,
} from "./support/scoreServerRig.ts";

const STAKE_SECONDS = 10;
const RULES: LedgerRules = {
  startBalance: 1_000,
  mostBalance: 1_150,
  topUp: { amount: 300, mostPerDay: 1, below: 100 },
  games: {
    toss: {
      mostStake: 600,
      stakeSeconds: STAKE_SECONDS,
      outcomes: { heads: { weight: 1, pays: 2 }, tails: { weight: 1, pays: 2 } },
    },
  },
};
const DEALS: Record<string, DealDefinition> = {
  tiles: { pile: ["a", "b", "c", "d", "e", "f", "g", "h"], hand: 2, mostDraw: 1, mostItems: 3, seats: 3 },
};

describe("play credits and dealt secrets on the Node score server", () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "score-ledger-"));
  // the server's draws, set by each test: heads is a draw of 0 out of 2, tails a 1
  const draws: number[] = [];
  // how far the server's clock runs ahead of the real one, kept well inside a role token's five minutes
  let ahead = 0;
  let roundClock: number | undefined;
  let sign: Signer;
  let server: RunningServer;

  const start = async (verifySignature: Parameters<typeof startServer>[0]["verifySignature"]): Promise<RunningServer> =>
    startServer({
      worldId: WORLD_ID,
      worldOrigin: ORIGIN,
      games: {},
      ledger: RULES,
      deals: DEALS,
      saves: {},
      verifySignature,
      dataDir,
      port: 0,
      nonceSecret: NONCE_SECRET,
      limits: { burst: 10_000 },
      randomBelow: (limit) => Math.min(draws.shift() ?? 0, limit - 1),
      now: () => (roundClock ?? Date.now()) + ahead,
    });
  const ask = async (subject: string, route: string, body: Record<string, unknown> = {}) =>
    postTo(server, route, { ...body, token: await tokenFrom(server, sign, subject) });
  const newRound = async (host: string): Promise<string> =>
    String((await ask(host, "/ledger/round", { game: "toss" })).body.roundId);
  const closeStakes = (): void => {
    ahead += (STAKE_SECONDS + 1) * 1_000;
  };
  const playRound = async (player: string, pick: string, amount: number, outcome: number): Promise<void> => {
    const roundId = await newRound(player);
    await ask(player, "/ledger/stake", { game: "toss", roundId, pick, amount });
    closeStakes();
    draws.push(outcome);
    await ask(player, "/ledger/settle", { game: "toss", roundId });
  };

  before(async () => {
    const signer = await localSigner();
    sign = signer.sign;
    server = await start(signer.verifySignature);
  });
  after(async () => {
    await server.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it("opens every account at the start balance and shows each game's odds as the server draws them", async () => {
    const { body } = await ask("account-anna", "/ledger/balance");
    assert.equal(body.balance, 1_000);
    assert.deepEqual(body.games, {
      toss: [
        { pick: "heads", chance: 0.5, pays: 2, returns: 1 },
        { pick: "tails", chance: 0.5, pays: 2, returns: 1 },
      ],
    });
    assert.deepEqual(body.topUp, { amount: 300, below: 100, left: 1, nextAt: null });
  });

  it("takes stakes until the round's window ends, draws the round once for everyone, and pays each player once", async () => {
    const roundId = await newRound("account-host");
    const stake = { game: "toss", roundId, pick: "heads", amount: 100 };
    assert.deepEqual((await ask("account-anna", "/ledger/stake", stake)).body.balance, 900);
    const again = await ask("account-anna", "/ledger/stake", stake);
    assert.deepEqual([again.body.balance, again.body.duplicate], [900, true]);
    const changed = await ask("account-anna", "/ledger/stake", { ...stake, amount: 50 });
    assert.deepEqual([changed.status, changed.body.refused], [409, "stake-differs"]);
    const early = await ask("account-anna", "/ledger/settle", { game: "toss", roundId });
    assert.deepEqual([early.status, early.body.refused], [409, "round-open"], "one staker can't close the round");
    assert.equal((await ask("account-ben", "/ledger/stake", { ...stake, pick: "tails" })).body.balance, 900);
    closeStakes();
    const late = await ask("account-cleo", "/ledger/stake", stake);
    assert.deepEqual([late.status, late.body.refused], [409, "round-closed"]);
    draws.push(0);
    const settled = await ask("account-anna", "/ledger/settle", { game: "toss", roundId });
    assert.deepEqual(settled.body, { outcome: "heads", paid: 200, balance: 1_100, duplicate: false });
    const retried = await ask("account-anna", "/ledger/settle", { game: "toss", roundId });
    assert.deepEqual(retried.body, { outcome: "heads", paid: 200, balance: 1_100, duplicate: true });
    const lost = await ask("account-ben", "/ledger/settle", { game: "toss", roundId });
    assert.deepEqual(lost.body, { outcome: "heads", paid: 0, balance: 900, duplicate: false }, "the outcome is the round's");
  });

  it("takes stakes only on a round the server issued, and starts only so many open rounds a host", async (context) => {
    // Measure simultaneous rounds, not how quickly this machine can send eight requests.
    roundClock = Date.now();
    context.after(() => {
      roundClock = undefined;
    });
    const made = await ask("account-anna", "/ledger/stake", { game: "toss", roundId: "page-made", pick: "heads", amount: 5 });
    assert.deepEqual([made.status, made.body.refused], [404, "round-unknown"]);
    for (let round = 0; round < MOST_OPEN_ROUNDS; round++) await newRound("account-ivy");
    const over = await ask("account-ivy", "/ledger/round", { game: "toss" });
    assert.deepEqual([over.status, over.body.refused], [429, "too-many-rounds"]);
    closeStakes();
    assert.match(await newRound("account-ivy"), /^[0-9a-f]{32}$/, "a closed round frees its place");
  });

  it("refuses a stake past the game's most, past the balance, or on a pick the game lacks, and a settle with no stake", async () => {
    const stake = { game: "toss", roundId: await newRound("account-dora"), pick: "heads" };
    const refusal = async (body: Record<string, unknown>, route = "/ledger/stake") =>
      (await ask("account-dora", route, body)).body.refused;
    assert.equal(await refusal({ ...stake, amount: 601 }), "stake-out-of-bounds");
    assert.equal(await refusal({ ...stake, amount: 0 }), "stake-out-of-bounds");
    assert.equal(await refusal({ ...stake, amount: -5 }), "stake-out-of-bounds", "a negative stake would be a credit");
    assert.equal(await refusal({ ...stake, pick: "edge", amount: 5 }), "bad-request");
    assert.equal(await refusal({ game: "toss", roundId: stake.roundId }, "/ledger/settle"), "no-stake");
    assert.equal(await refusal({ ...stake, game: "slots", amount: 5 }), "unknown-game");
    await ask("account-dora", "/ledger/stake", { ...stake, amount: 600 });
    assert.equal(await refusal({ ...stake, roundId: await newRound("account-dora"), amount: 401 }), "balance-too-low");
  });

  it("tops up only a low balance with nothing staked, as often as the world allows a day, and caps every balance", async () => {
    const early = await ask("account-eve", "/ledger/top-up");
    assert.deepEqual([early.status, early.body.refused], [422, "top-up-not-needed"]);
    await playRound("account-eve", "tails", 450, 0);
    await playRound("account-eve", "tails", 500, 0);
    const topped = await ask("account-eve", "/ledger/top-up");
    assert.equal(topped.body.balance, 350);
    assert.equal((topped.body.topUp as { left: number }).left, 0);
    await playRound("account-eve", "tails", 350, 0);
    const again = await ask("account-eve", "/ledger/top-up");
    assert.deepEqual([again.status, again.body.refused], [429, "top-up-limit"]);
    await playRound("account-finn", "heads", 600, 0);
    assert.equal((await ask("account-finn", "/ledger/balance")).body.balance, 1_150, "mostBalance holds");
  });

  it("never pays a round twice across a restart", async () => {
    const roundId = await newRound("account-gus");
    await ask("account-gus", "/ledger/stake", { game: "toss", roundId, pick: "heads", amount: 10 });
    closeStakes();
    draws.push(0);
    assert.equal((await ask("account-gus", "/ledger/settle", { game: "toss", roundId })).body.balance, 1_010);
    const signer = await localSigner();
    sign = signer.sign;
    await server.close();
    server = await start(signer.verifySignature);
    const retried = await ask("account-gus", "/ledger/settle", { game: "toss", roundId });
    assert.deepEqual([retried.body.balance, retried.body.duplicate], [1_010, true]);
  });

  it("deals only a deal it issued, each seat to the account its roster names, and shows a seat once its holder shows it", async () => {
    const started = await ask("account-anna", "/deal/start", { game: "tiles", roster: ["account-anna", "account-ben", null] });
    const dealId = String(started.body.dealId);
    assert.match(dealId, /^[0-9a-f]{32}$/);
    const made = await ask("account-anna", "/deal/items", { game: "tiles", dealId: "page-made", seat: 0 });
    assert.deepEqual([made.status, made.body.refused], [404, "deal-unknown"]);
    const taken = await ask("account-ben", "/deal/items", { game: "tiles", dealId, seat: 0 });
    assert.deepEqual([taken.status, taken.body.refused], [403, "not-your-seat"], "asking first wins no seat");
    const anna = await ask("account-anna", "/deal/items", { game: "tiles", dealId, seat: 0 });
    assert.deepEqual([anna.body.seat, (anna.body.items as string[]).length, anna.body.left], [0, 2, 6]);
    const again = await ask("account-anna", "/deal/items", { game: "tiles", dealId, seat: 0 });
    assert.deepEqual(again.body.items, anna.body.items, "asking again deals nothing new");
    const empty = await ask("account-cleo", "/deal/items", { game: "tiles", dealId, seat: 2 });
    assert.equal(empty.body.refused, "not-your-seat", "a seat the roster left empty");
    const ben = await ask("account-ben", "/deal/items", { game: "tiles", dealId, seat: 1, count: 3 });
    const benItems = ben.body.items as string[];
    assert.equal(benItems.length, 3);
    assert.equal(new Set([...(anna.body.items as string[]), ...benItems]).size, 5, "no item dealt twice");
    const tooMany = await ask("account-ben", "/deal/items", { game: "tiles", dealId, seat: 1, count: 4 });
    assert.equal(tooMany.body.refused, "too-many-items");
    assert.deepEqual((await ask("account-cleo", "/deal/shown", { game: "tiles", dealId })).body, { shown: [], held: [0, 1] });
    await ask("account-ben", "/deal/show", { game: "tiles", dealId });
    const shown = await ask("account-cleo", "/deal/shown", { game: "tiles", dealId });
    assert.deepEqual(shown.body.shown, [{ seat: 1, items: benItems }]);
    const outsider = await ask("account-cleo", "/deal/show", { game: "tiles", dealId });
    assert.equal(outsider.body.refused, "not-in-deal");
  });

  it("refuses a roster that doesn't fit the deal, and drops a dealer's oldest deal to start one past the most it keeps", async () => {
    const twice = await ask("account-jo", "/deal/start", { game: "tiles", roster: ["account-jo", "account-jo", null] });
    assert.deepEqual([twice.status, twice.body.refused], [422, "roster-invalid"]);
    const roster = ["account-jo", null, null];
    const deal = async (dealer: string): Promise<unknown> =>
      (await ask(dealer, "/deal/start", { game: "tiles", roster })).body.dealId;
    const refusal = async (dealId: unknown): Promise<unknown> =>
      (await ask("account-jo", "/deal/items", { game: "tiles", dealId, seat: 0 })).body.refused;
    const others = await deal("account-kim");
    const dealt: unknown[] = [];
    for (let hand = 0; hand <= MOST_OPEN_DEALS; hand++) dealt.push(await deal("account-jo"));
    assert.equal(new Set(dealt).size, MOST_OPEN_DEALS + 1, "every start answers a deal of its own");
    assert.equal(await refusal(dealt[0]), "deal-unknown");
    assert.deepEqual([await refusal(dealt[1]), await refusal(dealt.at(-1))], [undefined, undefined]);
    assert.equal(await refusal(others), undefined, "another dealer's deals stay");
  });

  it("serves the kit's page helpers end to end", async (context) => {
    context.mock.method(console, "warn", () => undefined);
    const page = { url: server.url };
    const ledger = creditLedger(appScene(sign, "account-hal", "Hal"), page);
    const balance = await ledger.balance();
    assert.ok(balance.ok && balance.value.balance === 1_000 && balance.value.games.toss?.[0]?.chance === 0.5);
    const round = await ledger.round("toss");
    if (!round.ok) assert.fail(round.message);
    assert.ok(round.value.closesAt > Date.now() + ahead);
    const stake = { game: "toss", roundId: round.value.roundId, pick: "tails", amount: 40 };
    const taken = await ledger.stake(stake);
    assert.deepEqual(taken, { ok: true, value: { balance: 960, duplicate: false, odds: balance.value.games.toss![1] } });
    closeStakes();
    draws.push(1);
    assert.deepEqual(await ledger.settle("toss", round.value.roundId), {
      ok: true,
      value: { outcome: "tails", paid: 80, balance: 1_040, duplicate: false },
    });
    const refused = await ledger.topUp();
    assert.deepEqual(!refused.ok && refused.reason, "top-up-not-needed");
    const deals = serverDeals(appScene(sign, "account-hal", "Hal"), page);
    assert.deepEqual(await deals.account(), { ok: true, value: "account-hal" });
    const started = await deals.start("tiles", [null, null, "account-hal"]);
    if (!started.ok) assert.fail(started.message);
    const { dealId } = started.value;
    const mine = await deals.items("tiles", dealId, 2);
    if (!mine.ok) assert.fail(mine.message);
    assert.equal(mine.value.items.length, 2);
    const shown = [{ seat: 2, items: mine.value.items }];
    assert.deepEqual(await deals.show("tiles", dealId), { ok: true, value: shown });
    assert.deepEqual(await deals.shown("tiles", dealId), { ok: true, value: { shown, held: [2] } });
  });
});

describe("the credit ledger's page helper", () => {
  it("reads top-ups a world turned off as off, never as one free now", async () => {
    const answers = [{ nonce: "n" }, { balance: 20, topUp: "off", games: {} }];
    const fetch = async (): Promise<Response> => Response.json(answers.shift());
    const scene = { GetRoleToken: async () => ({ token: "t", role: "visitor", staff: false, expiresAt: "" }) };
    const ledger = creditLedger(scene as unknown as Pick<BS.Scene, "GetRoleToken">, { url: "https://scores.test", fetch });
    assert.deepEqual(await ledger.balance(), { ok: true, value: { balance: 20, topUp: "off", games: {} } });
  });
});
