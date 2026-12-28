import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import { fairRandomInt, shuffled } from "../src/math/random.ts";
import { type DealDefinition, dealsProblem, newDeal, isRoster, seatDealt } from "../template/score-server/src/core/deals.ts";
import { rulesProblem, scoreKeeper } from "../template/score-server/src/core/keeper.ts";
import {
  drawOutcome,
  type LedgerAccount,
  type LedgerGame,
  type LedgerRules,
  ledgerRulesProblem,
  ledgerRulesWarnings,
  settled,
  toppedUp,
  topUpState,
} from "../template/score-server/src/core/ledger.ts";
import { LEDGER_ROUTES } from "../template/score-server/src/core/ledgerRoutes.ts";
import { ROUND_MEMORY_MS, sqlLedger } from "../template/score-server/src/core/ledgerStore.ts";
import { DEALS } from "../template/score-server/src/deals.ts";
import { GAMES } from "../template/score-server/src/games.ts";
import { ACCESS } from "../template/score-server/src/world/access.ts";
import { SAVES } from "../template/score-server/src/world/saves.ts";
import { LEDGER } from "../template/score-server/src/ledger.ts";
import { fileSql } from "../template/score-server/src/node/server.ts";

const WHEEL: LedgerGame = {
  mostStake: 10,
  stakeSeconds: 30,
  outcomes: { red: { weight: 3, pays: 2 }, gold: { weight: 1, pays: 3 } },
};
const RULES: LedgerRules = {
  startBalance: 100,
  mostBalance: 500,
  topUp: { amount: 50, mostPerDay: 1, below: 10 },
  games: { wheel: WHEEL },
};
const TILES: DealDefinition = { pile: ["a", "b", "c", "d"], hand: 2, mostDraw: 1, mostItems: 3, seats: 2 };
const SEATED = { dealer: "anna", roster: ["anna", "ben"] };

describe("a world's ledger rules", () => {
  it("passes the template's own rules and deals", () => {
    assert.equal(rulesProblem({ games: GAMES, ledger: LEDGER, deals: DEALS, saves: SAVES, access: ACCESS }), null);
  });

  it("names what's wrong: a start past the cap, a game with one outcome, a weight of zero, a negative payout", () => {
    const problem = (rules: Partial<LedgerRules>): string | null => ledgerRulesProblem({ ...RULES, ...rules });
    assert.match(problem({ startBalance: 600 })!, /startBalance/);
    assert.match(problem({ games: { wheel: { ...WHEEL, outcomes: { red: { weight: 1, pays: 2 } } } } })!, /two outcomes/);
    assert.match(
      problem({ games: { wheel: { ...WHEEL, outcomes: { ...WHEEL.outcomes, red: { weight: 0, pays: 2 } } } } })!,
      /weight/,
    );
    assert.match(
      problem({ games: { wheel: { ...WHEEL, outcomes: { ...WHEEL.outcomes, red: { weight: 1, pays: -1 } } } } })!,
      /pays/,
    );
    assert.match(problem({ topUp: { amount: 50, mostPerDay: 1.5, below: 10 } })!, /topUp/);
    const heavy = { a: { weight: 2 ** 31, pays: 2 }, b: { weight: 2 ** 31 + 1, pays: 2 } };
    assert.match(problem({ games: { wheel: { ...WHEEL, outcomes: heavy } } })!, /weights add up/);
    assert.match(problem({ games: { wheel: { ...WHEEL, stakeSeconds: 0 } } })!, /stakeSeconds/);
  });

  it("warns of a pick that pays back its stake or more on average, and of none in the template's rules", () => {
    assert.deepEqual(ledgerRulesWarnings(LEDGER), []);
    const warnings = ledgerRulesWarnings(RULES);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /^wheel\.red: .*1\.50 times.*below 1\.33/);
  });

  it("keeps the ledger to balance, top-up, round, stake and settle: nothing buys, sells, sends or cashes out credits", () => {
    assert.deepEqual(
      [...LEDGER_ROUTES],
      ["/ledger/balance", "/ledger/top-up", "/ledger/round", "/ledger/stake", "/ledger/settle"],
    );
  });

  it("answers every request with its reason when the world's rules break one, rather than serving them", async (context) => {
    context.mock.method(console, "error", () => undefined);
    const handle = scoreKeeper({
      worldId: "1",
      worldOrigin: "https://world.example",
      games: {},
      store: {} as never,
      ledger: { ...RULES, startBalance: -1 },
      ledgerStore: {} as never,
      deals: {},
      saves: {},
      dealStore: {} as never,
      accessStore: {} as never,
      itemStore: {} as never,
      stopStore: {} as never,
      backups: {} as never,
      nonces: {} as never,
      verifySignature: async () => ({}),
    });
    const response = await handle(new Request("https://scores.test/nonce", { method: "POST", body: "{}" }));
    assert.deepEqual([response.status, ((await response.json()) as { refused: string }).refused], [500, "rules-invalid"]);
  });
});

describe("a player's credits", () => {
  it("counts open stakes in the top-up floor, so staking a balance away earns no top-up", () => {
    assert.deepEqual(toppedUp(RULES, { balance: 5, topUpsAt: [] }, 0, 10), { refused: "top-up-not-needed" });
    assert.equal((toppedUp(RULES, { balance: 5, topUpsAt: [] }, 0, 4) as LedgerAccount).balance, 55);
  });

  it("says top-ups are off when the world allows none, rather than a next time that reads as free now", () => {
    const fresh = { balance: 5, topUpsAt: [] };
    assert.equal(topUpState({ ...RULES, topUp: { ...RULES.topUp, mostPerDay: 0 } }, fresh, 0), "off");
    assert.equal(topUpState({ ...RULES, topUp: { ...RULES.topUp, amount: 0 } }, fresh, 0), "off");
    assert.deepEqual(topUpState(RULES, fresh, 0), { amount: 50, below: 10, left: 1, nextAt: null });
  });

  it("refunds a stake whose pick or drawn outcome the world has since taken out of the game", () => {
    const account = { balance: 90, topUpsAt: [] };
    const settle = (pick: string, outcome: string): number =>
      settled(RULES, WHEEL, account, { pick, amount: 10, paid: null }, outcome).paid;
    assert.equal(settle("red", "silver"), 10, "the drawn outcome is gone");
    assert.equal(settle("purple", "red"), 10, "the pick is gone");
    assert.equal(settle("gold", "red"), 0);
    assert.equal(settle("red", "red"), 20);
  });

  it("forgets a round past its memory with every stake on it, settled or not, and a closed round nobody staked on", () => {
    const store = sqlLedger(fileSql(new DatabaseSync(":memory:")));
    const account = { balance: 90, topUpsAt: [] };
    store.startRound("wheel", "old", { host: "anna", closesAt: 1_000 }, 0);
    store.keepStake("wheel", "old", "ben", { pick: "red", amount: 10, paid: null }, account);
    store.startRound("wheel", "empty", { host: "anna", closesAt: 2_000 }, 0);
    assert.equal(store.openStakes("ben"), 10);
    store.startRound("wheel", "new", { host: "anna", closesAt: ROUND_MEMORY_MS + 5_000 }, ROUND_MEMORY_MS + 2_000);
    assert.equal(store.round("wheel", "old"), null);
    assert.equal(store.stake("wheel", "old", "ben"), null);
    assert.equal(store.openStakes("ben"), 0);
    assert.equal(store.round("wheel", "empty"), null);
    assert.notEqual(store.round("wheel", "new"), null);
  });
});

describe("the server's draws", () => {
  it("lands on each outcome as often as its weight says", () => {
    const landed = [0, 1, 2, 3].map((draw) => drawOutcome(WHEEL, () => draw));
    assert.deepEqual(landed, ["red", "red", "red", "gold"]);
  });

  it("refuses a limit one 32-bit word can't draw fairly, rather than drawing forever", () => {
    assert.throws(() => fairRandomInt(2 ** 32 + 1), RangeError);
    assert.throws(() => fairRandomInt(0), RangeError);
    assert.ok(fairRandomInt(2 ** 32) < 2 ** 32);
  });

  it("draws every whole number below the limit and nothing else, and shuffles every item in once", () => {
    const seen = new Set(Array.from({ length: 600 }, () => fairRandomInt(6)));
    assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4, 5]);
    const items = ["a", "b", "c", "d", "e"];
    assert.deepEqual(shuffled(items).sort(), items);
    assert.deepEqual(
      shuffled(items, () => 0),
      ["b", "c", "d", "e", "a"],
      "a seeded source shuffles alike everywhere",
    );
  });
});

describe("a deal", () => {
  it("deals from the shuffled pile in order and refuses a draw past what is left", () => {
    const deal = newDeal(TILES, () => 0, SEATED);
    const first = seatDealt(TILES, deal, { seat: 0, player: "anna", count: 3 });
    assert.ok(!("refused" in first));
    assert.deepEqual(first.seats[0]?.items, deal.order.slice(0, 3));
    assert.deepEqual(seatDealt(TILES, first, { seat: 1, player: "ben" }), { refused: "pile-empty" });
    assert.deepEqual(seatDealt(TILES, first, { seat: 0, player: "anna", count: 2 }), { refused: "too-many-items" });
  });

  it("deals a seat to the account the roster names alone, and no more at once than the game draws", () => {
    const deal = newDeal(TILES, () => 0, { dealer: "anna", roster: ["anna", null] });
    assert.deepEqual(seatDealt(TILES, deal, { seat: 0, player: "ben" }), { refused: "not-your-seat" });
    assert.deepEqual(seatDealt(TILES, deal, { seat: 1, player: "ben" }), { refused: "not-your-seat" }, "an empty seat");
    const wide = { ...TILES, mostItems: 4, pile: ["a", "b", "c", "d", "e"] };
    const dealt = seatDealt(
      wide,
      newDeal(wide, () => 0, SEATED),
      { seat: 0, player: "anna" },
    );
    assert.ok(!("refused" in dealt));
    assert.deepEqual(seatDealt(wide, dealt, { seat: 0, player: "anna", count: 4 }), { refused: "draw-too-large" });
    assert.ok(!("refused" in seatDealt(wide, dealt, { seat: 0, player: "anna", count: 3 })));
  });

  it("takes a roster of the deal's seats, each account at most once and at least one seat filled", () => {
    assert.ok(isRoster(TILES, ["anna", null]));
    assert.ok(!isRoster(TILES, ["anna"]), "one entry a seat");
    assert.ok(!isRoster(TILES, ["anna", "anna"]));
    assert.ok(!isRoster(TILES, [null, null]));
    assert.ok(!isRoster(TILES, ["anna", 7]));
  });

  it("names a deal the pile can't fill", () => {
    assert.match(dealsProblem({ big: { ...TILES, hand: 3 } })!, /too few/);
    assert.match(dealsProblem({ empty: { ...TILES, pile: [] } })!, /needs items/);
    assert.match(dealsProblem({ draws: { ...TILES, mostDraw: -1 } })!, /mostDraw/);
  });
});
