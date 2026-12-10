import {
  drawOutcome,
  type LedgerAccount,
  type LedgerRules,
  newAccount,
  oddsOf,
  settled,
  staked,
  toppedUp,
  topUpState,
} from "./ledger.ts";
import { type LedgerStore, MOST_OPEN_ROUNDS } from "./ledgerStore.ts";
import type { RandomBelow } from "../kit/math/shuffle.ts";
import { isRefused, refuse } from "./refusals.ts";
import { readGameRequest, readRoundRequest, readSigned, readStakeRequest } from "./requests.ts";
import { definedAs, type Identify, type Route } from "./route.ts";

export interface LedgerSetup {
  rules: LedgerRules;
  store: LedgerStore;
  randomBelow: RandomBelow;
  // a fresh id nobody can guess, for a round
  newId(): string;
  now(): number;
}

// The ledger's whole surface: no route buys, sells, sends or cashes out credits, and none takes a balance from the page.
export const LEDGER_ROUTES = ["/ledger/balance", "/ledger/top-up", "/ledger/round", "/ledger/stake", "/ledger/settle"] as const;

export function ledgerRoutes(setup: LedgerSetup, who: Identify): Record<(typeof LEDGER_ROUTES)[number], Route> {
  const { rules, store, now } = setup;
  const accountOf = (player: string): LedgerAccount => store.account(player) ?? newAccount(rules);
  const balanceAnswer = (account: LedgerAccount, at: number): Record<string, unknown> => ({
    balance: account.balance,
    topUp: topUpState(rules, account, at),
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
      const account = toppedUp(rules, accountOf(identity.player), at, store.openStakes(identity.player));
      if (isRefused(account)) return account;
      store.keepAccount(identity.player, account);
      return balanceAnswer(account, at);
    },
    // the table's host starts each round, so no staker can make up a round or close one early
    "/ledger/round": async (body) => {
      const request = readGameRequest(body);
      if (isRefused(request)) return request;
      const game = definedAs(rules.games, request.game);
      if (!game) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const at = now();
      if (store.openRounds(identity.player, at) >= MOST_OPEN_ROUNDS) return refuse("too-many-rounds");
      const roundId = setup.newId();
      const closesAt = at + game.stakeSeconds * 1_000;
      store.startRound(request.game, roundId, { host: identity.player, closesAt }, at);
      return { roundId, closesAt };
    },
    "/ledger/stake": async (body) => {
      const request = readStakeRequest(body);
      if (isRefused(request)) return request;
      const game = definedAs(rules.games, request.game);
      if (!game) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      // nothing below awaits, so no other request lands between these checks and the write
      const round = store.round(request.game, request.roundId);
      if (!round) return refuse("round-unknown");
      const held = store.stake(request.game, request.roundId, identity.player);
      if (!held && now() >= round.closesAt) return refuse("round-closed");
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
      const round = store.round(request.game, roundId);
      if (!round) return refuse("round-unknown");
      const at = now();
      if (at < round.closesAt) return refuse("round-open");
      const outcome = round.outcome ?? drawOutcome(game, setup.randomBelow);
      if (round.outcome === null) store.keepOutcome(request.game, roundId, outcome);
      const account = accountOf(identity.player);
      if (held.paid !== null) return { outcome, paid: held.paid, balance: account.balance, duplicate: true };
      const result = settled(rules, game, account, held, outcome);
      store.keepSettlement(request.game, roundId, identity.player, { ...held, paid: result.paid }, result.account, at);
      return { outcome, paid: result.paid, balance: result.account.balance, duplicate: false };
    },
  };
}
