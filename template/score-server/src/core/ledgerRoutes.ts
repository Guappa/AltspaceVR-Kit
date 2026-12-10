import {
  drawOutcome,
  type LedgerAccount,
  type LedgerRules,
  newAccount,
  nextTopUpAt,
  oddsOf,
  settled,
  staked,
  toppedUp,
  topUpsWithin,
} from "./ledger.ts";
import type { LedgerStore } from "./ledgerStore.ts";
import type { RandomBelow } from "../kit/math/shuffle.ts";
import { isRefused, refuse } from "./refusals.ts";
import { readRoundRequest, readSigned, readStakeRequest } from "./requests.ts";
import { definedAs, type Identify, type Route } from "./route.ts";

export interface LedgerSetup {
  rules: LedgerRules;
  store: LedgerStore;
  randomBelow: RandomBelow;
  now(): number;
}

// The ledger's whole surface: no route buys, sells, sends or cashes out credits, and none takes a balance from the page.
export const LEDGER_ROUTES = ["/ledger/balance", "/ledger/top-up", "/ledger/stake", "/ledger/settle"] as const;

export function ledgerRoutes(setup: LedgerSetup, who: Identify): Record<(typeof LEDGER_ROUTES)[number], Route> {
  const { rules, store, now } = setup;
  const accountOf = (player: string): LedgerAccount => store.account(player) ?? newAccount(rules);
  const balanceAnswer = (account: LedgerAccount, at: number): Record<string, unknown> => ({
    balance: account.balance,
    topUp: {
      amount: rules.topUp.amount,
      below: rules.topUp.below,
      left: Math.max(0, rules.topUp.mostPerDay - topUpsWithin(account, at).length),
      nextAt: nextTopUpAt(rules, account, at),
    },
    games: Object.fromEntries(Object.entries(rules.games).map(([name, game]) => [name, oddsOf(game)])),
  });
  return {
    "/ledger/balance": async (body) => {
      const request = readSigned(body);
      if (isRefused(request)) return request;
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      return balanceAnswer(accountOf(identity.player), now());
    },
    "/ledger/top-up": async (body) => {
      const request = readSigned(body);
      if (isRefused(request)) return request;
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const at = now();
      const account = toppedUp(rules, accountOf(identity.player), at);
      if (isRefused(account)) return account;
      store.keepAccount(identity.player, account);
      return balanceAnswer(account, at);
    },
    "/ledger/stake": async (body) => {
      const request = readStakeRequest(body);
      if (isRefused(request)) return request;
      const game = definedAs(rules.games, request.game);
      if (!game) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      // nothing below awaits, so no other request lands between these checks and the write
      const held = store.stake(request.game, request.roundId, identity.player);
      if (!held && store.outcome(request.game, request.roundId) !== null) return refuse("round-closed");
      const taken = staked(game, accountOf(identity.player), held, request);
      if (isRefused(taken)) return taken;
      if (!taken.duplicate) store.keepStake(request.game, request.roundId, identity.player, taken.stake, taken.account);
      const odds = oddsOf(game).find((pick) => pick.pick === taken.stake.pick);
      return { balance: taken.account.balance, duplicate: taken.duplicate, odds };
    },
    "/ledger/settle": async (body) => {
      const request = readRoundRequest(body);
      if (isRefused(request)) return request;
      const game = definedAs(rules.games, request.game);
      if (!game) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const { roundId } = request;
      const held = store.stake(request.game, roundId, identity.player);
      if (!held) return refuse("no-stake");
      const at = now();
      const drawn = store.outcome(request.game, roundId);
      const outcome = drawn ?? drawOutcome(game, setup.randomBelow);
      if (drawn === null) store.keepOutcome(request.game, roundId, outcome, at);
      const account = accountOf(identity.player);
      if (held.paid !== null) return { outcome, paid: held.paid, balance: account.balance, duplicate: true };
      const result = settled(rules, game, account, held, outcome);
      store.keepSettlement(request.game, roundId, identity.player, { ...held, paid: result.paid }, result.account, at);
      return { outcome, paid: result.paid, balance: result.account.balance, duplicate: false };
    },
  };
}
