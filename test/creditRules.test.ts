import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cryptoRandomBelow, shuffled } from "../src/math/shuffle.ts";
import { type DealDefinition, dealsProblem, newDeal, seatDealt } from "../template/score-server/src/core/deals.ts";
import { rulesProblem, scoreKeeper } from "../template/score-server/src/core/keeper.ts";
import { drawOutcome, type LedgerGame, type LedgerRules, ledgerRulesProblem } from "../template/score-server/src/core/ledger.ts";
import { LEDGER_ROUTES } from "../template/score-server/src/core/ledgerRoutes.ts";
import { DEALS } from "../template/score-server/src/deals.ts";
import { LEDGER } from "../template/score-server/src/ledger.ts";

const WHEEL: LedgerGame = { mostStake: 10, outcomes: { red: { weight: 3, pays: 2 }, gold: { weight: 1, pays: 3 } } };
const RULES: LedgerRules = {
  startBalance: 100,
  mostBalance: 500,
  topUp: { amount: 50, mostPerDay: 1, below: 10 },
  games: { wheel: WHEEL },
};
const TILES: DealDefinition = { pile: ["a", "b", "c", "d"], hand: 2, mostItems: 3, seats: 2 };

describe("a world's ledger rules", () => {
  it("passes the template's own rules and deals", () => {
    assert.equal(rulesProblem({ ledger: LEDGER, deals: DEALS }), null);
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
  });

  it("keeps the ledger to balance, top-up, stake and settle: nothing buys, sells, sends or cashes out credits", () => {
    assert.deepEqual([...LEDGER_ROUTES], ["/ledger/balance", "/ledger/top-up", "/ledger/stake", "/ledger/settle"]);
  });

  it("answers every request with its reason when the world's rules break one, rather than serving them", async (context) => {
    context.mock.method(console, "error", () => undefined);
    const handle = scoreKeeper({
      worldId: "1",
      worldOrigin: "https://lantern-garden.example",
      games: {},
      store: {} as never,
      ledger: { ...RULES, startBalance: -1 },
      ledgerStore: {} as never,
      deals: {},
      dealStore: {} as never,
      nonces: {} as never,
      verifySignature: async () => ({}),
    });
    const response = await handle(new Request("https://scores.test/nonce", { method: "POST", body: "{}" }));
    assert.deepEqual([response.status, ((await response.json()) as { refused: string }).refused], [500, "rules-invalid"]);
  });
});

describe("the server's draws", () => {
  it("lands on each outcome as often as its weight says", () => {
    const landed = [0, 1, 2, 3].map((draw) => drawOutcome(WHEEL, () => draw));
    assert.deepEqual(landed, ["red", "red", "red", "gold"]);
  });

  it("draws every whole number below the limit and nothing else, and shuffles every item in once", () => {
    const seen = new Set(Array.from({ length: 600 }, () => cryptoRandomBelow(6)));
    assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4, 5]);
    const items = ["a", "b", "c", "d", "e"];
    assert.deepEqual(shuffled(items, cryptoRandomBelow).sort(), items);
    assert.deepEqual(
      shuffled(items, () => 0),
      ["b", "c", "d", "e", "a"],
      "a seeded source shuffles alike everywhere",
    );
  });
});

describe("a deal", () => {
  it("deals from the shuffled pile in order and refuses a draw past what is left", () => {
    const deal = newDeal(TILES, () => 0);
    const first = seatDealt(TILES, deal, { seat: 0, player: "anna", count: 3 });
    assert.ok(!("refused" in first));
    assert.deepEqual(first.seats[0]?.items, deal.order.slice(0, 3));
    assert.deepEqual(seatDealt(TILES, first, { seat: 1, player: "ben" }), { refused: "pile-empty" });
    assert.deepEqual(seatDealt(TILES, first, { seat: 0, player: "anna", count: 2 }), { refused: "too-many-items" });
  });

  it("names a deal the pile can't fill", () => {
    assert.match(dealsProblem({ big: { ...TILES, hand: 3 } })!, /too few/);
    assert.match(dealsProblem({ empty: { ...TILES, pile: [] } })!, /needs items/);
  });
});
