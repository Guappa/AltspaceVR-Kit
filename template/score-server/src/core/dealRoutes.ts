import type { DealStore } from "./dealStore.ts";
import { type DealDefinition, newDeal, seatDealt, seatShown, shownSeats } from "./deals.ts";
import type { RandomBelow } from "../kit/math/shuffle.ts";
import { isRefused, refuse } from "./refusals.ts";
import { readDealRequest, readSeatRequest } from "./requests.ts";
import { definedAs, type Identify, type Route } from "./route.ts";

export interface DealSetup {
  deals: Readonly<Record<string, DealDefinition>>;
  store: DealStore;
  randomBelow: RandomBelow;
  now(): number;
}

// Each answer goes to the token's player alone: a seat's items to its holder, and only shown seats to anyone else.
export function dealRoutes(setup: DealSetup, who: Identify): Record<string, Route> {
  const { deals, store, now } = setup;
  return {
    "/deal/items": async (body) => {
      const request = readSeatRequest(body);
      if (isRefused(request)) return request;
      const definition = definedAs(deals, request.game);
      if (!definition) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const at = now();
      const deal = store.deal(request.game, request.dealId, at) ?? newDeal(definition, setup.randomBelow);
      const dealt = seatDealt(definition, deal, { seat: request.seat, player: identity.player, count: request.count });
      if (isRefused(dealt)) return dealt;
      store.keepDeal(request.game, request.dealId, dealt, at);
      return { seat: request.seat, items: dealt.seats[request.seat]!.items, left: dealt.order.length - dealt.next };
    },
    "/deal/show": async (body) => {
      const request = readDealRequest(body);
      if (isRefused(request)) return request;
      if (!definedAs(deals, request.game)) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const at = now();
      const deal = store.deal(request.game, request.dealId, at);
      const shown = deal ? seatShown(deal, identity.player) : refuse("not-in-deal");
      if (isRefused(shown)) return shown;
      store.keepDeal(request.game, request.dealId, shown, at);
      return { shown: shownSeats(shown) };
    },
    "/deal/shown": async (body) => {
      const request = readDealRequest(body);
      if (isRefused(request)) return request;
      if (!definedAs(deals, request.game)) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const deal = store.deal(request.game, request.dealId, now());
      return { shown: deal ? shownSeats(deal) : [], held: deal ? deal.seats.flatMap((seat, index) => (seat ? [index] : [])) : [] };
    },
  };
}
