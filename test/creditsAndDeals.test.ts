import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { creditLedger } from "../src/features/creditLedger.ts";
import { serverDeals } from "../src/features/tables/serverDeals.ts";
import type { DealDefinition } from "../template/score-server/src/core/deals.ts";
import type { LedgerRules } from "../template/score-server/src/core/ledger.ts";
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

const RULES: LedgerRules = {
  startBalance: 1_000,
  mostBalance: 1_150,
  topUp: { amount: 300, mostPerDay: 1, below: 100 },
  games: { toss: { mostStake: 600, outcomes: { heads: { weight: 1, pays: 2 }, tails: { weight: 1, pays: 2 } } } },
};
const DEALS: Record<string, DealDefinition> = {
  tiles: { pile: ["a", "b", "c", "d", "e", "f", "g", "h"], hand: 2, mostItems: 3, seats: 3 },
};

describe("play credits and dealt secrets on the Node score server", () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "score-ledger-"));
  // the server's draws, set by each test: heads is a draw of 0 out of 2, tails a 1
  const draws: number[] = [];
  let sign: Signer;
  let server: RunningServer;

  const start = async (verifySignature: Parameters<typeof startServer>[0]["verifySignature"]): Promise<RunningServer> =>
    startServer({
      worldId: WORLD_ID,
      worldOrigin: ORIGIN,
      games: {},
      ledger: RULES,
      deals: DEALS,
      verifySignature,
      dataDir,
      port: 0,
      nonceSecret: NONCE_SECRET,
      limits: { burst: 10_000 },
      randomBelow: (limit) => Math.min(draws.shift() ?? 0, limit - 1),
    });
  const ask = async (subject: string, route: string, body: Record<string, unknown> = {}) =>
    postTo(server, route, { ...body, token: await tokenFrom(server, sign, subject) });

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

  it("takes a stake once, draws the round once for everyone, and pays each player once", async () => {
    const stake = { game: "toss", roundId: "round-1", pick: "heads", amount: 100 };
    assert.deepEqual((await ask("account-anna", "/ledger/stake", stake)).body.balance, 900);
    const again = await ask("account-anna", "/ledger/stake", stake);
    assert.deepEqual([again.body.balance, again.body.duplicate], [900, true]);
    const changed = await ask("account-anna", "/ledger/stake", { ...stake, amount: 50 });
    assert.deepEqual([changed.status, changed.body.refused], [409, "stake-differs"]);
    assert.equal((await ask("account-ben", "/ledger/stake", { ...stake, pick: "tails" })).body.balance, 900);
    draws.push(0);
    const settled = await ask("account-anna", "/ledger/settle", { game: "toss", roundId: "round-1" });
    assert.deepEqual(settled.body, { outcome: "heads", paid: 200, balance: 1_100, duplicate: false });
    const retried = await ask("account-anna", "/ledger/settle", { game: "toss", roundId: "round-1" });
    assert.deepEqual(retried.body, { outcome: "heads", paid: 200, balance: 1_100, duplicate: true });
    const lost = await ask("account-ben", "/ledger/settle", { game: "toss", roundId: "round-1" });
    assert.deepEqual(lost.body, { outcome: "heads", paid: 0, balance: 900, duplicate: false }, "the outcome is the round's");
    const late = await ask("account-cleo", "/ledger/stake", stake);
    assert.deepEqual([late.status, late.body.refused], [409, "round-closed"]);
  });

  it("refuses a stake past the game's most, past the balance, or on a pick the game lacks, and a settle with no stake", async () => {
    const stake = { game: "toss", roundId: "round-2", pick: "heads" };
    const refusal = async (body: Record<string, unknown>, route = "/ledger/stake") =>
      (await ask("account-dora", route, body)).body.refused;
    assert.equal(await refusal({ ...stake, amount: 601 }), "stake-out-of-bounds");
    assert.equal(await refusal({ ...stake, amount: 0 }), "stake-out-of-bounds");
    assert.equal(await refusal({ ...stake, amount: -5 }), "stake-out-of-bounds", "a negative stake would be a credit");
    assert.equal(await refusal({ ...stake, pick: "edge", amount: 5 }), "bad-request");
    assert.equal(await refusal({ game: "toss", roundId: "round-2" }, "/ledger/settle"), "no-stake");
    assert.equal(await refusal({ ...stake, game: "slots", amount: 5 }), "unknown-game");
    await ask("account-dora", "/ledger/stake", { ...stake, amount: 600 });
    assert.equal(await refusal({ ...stake, roundId: "round-3", amount: 401 }), "balance-too-low");
  });

  it("tops up only a low balance, as often as the world allows a day, and caps every balance", async () => {
    const early = await ask("account-eve", "/ledger/top-up");
    assert.deepEqual([early.status, early.body.refused], [422, "top-up-not-needed"]);
    for (const [roundId, amount] of [
      ["low-1", 450],
      ["low-2", 500],
    ] as const) {
      await ask("account-eve", "/ledger/stake", { game: "toss", roundId, pick: "tails", amount });
      draws.push(0);
      await ask("account-eve", "/ledger/settle", { game: "toss", roundId });
    }
    const topped = await ask("account-eve", "/ledger/top-up");
    assert.equal(topped.body.balance, 350);
    assert.equal((topped.body.topUp as { left: number }).left, 0);
    await ask("account-eve", "/ledger/stake", { game: "toss", roundId: "low-3", pick: "tails", amount: 350 });
    draws.push(0);
    await ask("account-eve", "/ledger/settle", { game: "toss", roundId: "low-3" });
    const again = await ask("account-eve", "/ledger/top-up");
    assert.deepEqual([again.status, again.body.refused], [429, "top-up-limit"]);
    await ask("account-finn", "/ledger/stake", { game: "toss", roundId: "high-1", pick: "heads", amount: 600 });
    draws.push(0);
    const capped = await ask("account-finn", "/ledger/settle", { game: "toss", roundId: "high-1" });
    assert.deepEqual([capped.body.paid, capped.body.balance], [1_200, 1_150], "mostBalance holds");
  });

  it("never pays a round twice across a restart", async () => {
    await ask("account-gus", "/ledger/stake", { game: "toss", roundId: "round-9", pick: "heads", amount: 10 });
    draws.push(0);
    assert.equal((await ask("account-gus", "/ledger/settle", { game: "toss", roundId: "round-9" })).body.balance, 1_010);
    const signer = await localSigner();
    sign = signer.sign;
    await server.close();
    server = await start(signer.verifySignature);
    const retried = await ask("account-gus", "/ledger/settle", { game: "toss", roundId: "round-9" });
    assert.deepEqual([retried.body.balance, retried.body.duplicate], [1_010, true]);
  });

  it("deals each seat to the first account that asks, once, and shows a seat only once its holder shows it", async () => {
    const anna = await ask("account-anna", "/deal/items", { game: "tiles", dealId: "deal-1", seat: 0 });
    assert.deepEqual([anna.body.seat, (anna.body.items as string[]).length, anna.body.left], [0, 2, 6]);
    const again = await ask("account-anna", "/deal/items", { game: "tiles", dealId: "deal-1", seat: 0 });
    assert.deepEqual(again.body.items, anna.body.items, "asking again deals nothing new");
    const taken = await ask("account-ben", "/deal/items", { game: "tiles", dealId: "deal-1", seat: 0 });
    assert.deepEqual([taken.status, taken.body.refused], [409, "seat-taken"]);
    const second = await ask("account-anna", "/deal/items", { game: "tiles", dealId: "deal-1", seat: 1 });
    assert.equal(second.body.refused, "holds-another-seat");
    const ben = await ask("account-ben", "/deal/items", { game: "tiles", dealId: "deal-1", seat: 1, count: 3 });
    const benItems = ben.body.items as string[];
    assert.equal(benItems.length, 3);
    assert.equal(new Set([...(anna.body.items as string[]), ...benItems]).size, 5, "no item dealt twice");
    const tooMany = await ask("account-ben", "/deal/items", { game: "tiles", dealId: "deal-1", seat: 1, count: 4 });
    assert.equal(tooMany.body.refused, "too-many-items");
    assert.deepEqual((await ask("account-cleo", "/deal/shown", { game: "tiles", dealId: "deal-1" })).body, {
      shown: [],
      held: [0, 1],
    });
    await ask("account-ben", "/deal/show", { game: "tiles", dealId: "deal-1" });
    const shown = await ask("account-cleo", "/deal/shown", { game: "tiles", dealId: "deal-1" });
    assert.deepEqual(shown.body.shown, [{ seat: 1, items: benItems }]);
    const outsider = await ask("account-cleo", "/deal/show", { game: "tiles", dealId: "deal-1" });
    assert.equal(outsider.body.refused, "not-in-deal");
  });

  it("serves the kit's page helpers end to end", async (context) => {
    context.mock.method(console, "warn", () => undefined);
    const page = { url: server.url };
    const ledger = creditLedger(appScene(sign, "account-hal", "Hal"), page);
    const balance = await ledger.balance();
    assert.ok(balance.ok && balance.value.balance === 1_000 && balance.value.games.toss?.[0]?.chance === 0.5);
    const stake = { game: "toss", roundId: "page-round", pick: "tails", amount: 40 };
    const taken = await ledger.stake(stake);
    assert.deepEqual(taken, { ok: true, value: { balance: 960, duplicate: false, odds: balance.value.games.toss![1] } });
    draws.push(1);
    assert.deepEqual(await ledger.settle("toss", "page-round"), {
      ok: true,
      value: { outcome: "tails", paid: 80, balance: 1_040, duplicate: false },
    });
    const refused = await ledger.topUp();
    assert.deepEqual(!refused.ok && refused.reason, "top-up-not-needed");
    const deals = serverDeals(appScene(sign, "account-hal", "Hal"), page);
    const mine = await deals.items("tiles", "page-deal", 2);
    if (!mine.ok) assert.fail(mine.message);
    assert.equal(mine.value.items.length, 2);
    const shown = [{ seat: 2, items: mine.value.items }];
    assert.deepEqual(await deals.show("tiles", "page-deal"), { ok: true, value: shown });
    assert.deepEqual(await deals.shown("tiles", "page-deal"), { ok: true, value: { shown, held: [2] } });
  });
});
