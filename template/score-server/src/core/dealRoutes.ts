import { type DealStore, MOST_OPEN_DEALS } from "./dealStore.ts";
import { type DealDefinition, isRoster, newDeal, seatDealt, seatShown, shownSeats } from "./deals.ts";
import type { RandomBelow } from "../kit/math/shuffle.ts";
import { isRefused, refuse } from "./refusals.ts";
import { readDealRequest, readDealStartRequest, readSeatRequest } from "./requests.ts";
import { definedAs, type Identify, type Route } from "./route.ts";

export interface DealSetup {
  deals: Readonly<Record<string, DealDefinition>>;
  store: DealStore;
  randomBelow: RandomBelow;
  // a fresh id nobody can guess, for a deal
  newId(): string;
  now(): number;
}

// Each answer goes to the token's player alone: a seat's items to the account its roster names, only shown seats to anyone else.
export function dealRoutes(setup: DealSetup, who: Identify): Record<string, Route> {
  const { deals, store, now } = setup;
  return {
    "/deal/start": async (body) => {
      const request = readDealStartRequest(body);
      if (isRefused(request)) return request;
      const definition = definedAs(deals, request.game);
      if (!definition) return refuse("unknown-game");
      if (!isRoster(definition, request.roster)) return refuse("roster-invalid", "roster");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const at = now();
      if (store.openDeals(identity.player, at) >= MOST_OPEN_DEALS) return refuse("too-many-deals");
      const dealId = setup.newId();
      const deal = newDeal(definition, setup.randomBelow, { dealer: identity.player, roster: request.roster });
      store.startDeal(request.game, dealId, deal, at);
      return { dealId };
    },
    "/deal/items": async (body) => {
      const request = readSeatRequest(body);
      if (isRefused(request)) return request;
      const definition = definedAs(deals, request.game);
      if (!definition) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const deal = store.deal(request.game, request.dealId, now());
      if (!deal) return refuse("deal-unknown");
      const dealt = seatDealt(definition, deal, { seat: request.seat, player: identity.player, count: request.count });
      if (isRefused(dealt)) return dealt;
      store.keepDeal(request.game, request.dealId, dealt);
      return { seat: request.seat, items: dealt.seats[request.seat]!.items, left: dealt.order.length - dealt.next };
    },
    "/deal/show": async (body) => {
      const request = readDealRequest(body);
      if (isRefused(request)) return request;
      if (!definedAs(deals, request.game)) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const deal = store.deal(request.game, request.dealId, now());
      const shown = deal ? seatShown(deal, identity.player) : refuse("deal-unknown");
      if (isRefused(shown)) return shown;
      store.keepDeal(request.game, request.dealId, shown);
      return { shown: shownSeats(shown) };
    },
    "/deal/shown": async (body) => {
      const request = readDealRequest(body);
      if (isRefused(request)) return request;
      if (!definedAs(deals, request.game)) return refuse("unknown-game");
      const identity = await who(request.token);
      if (isRefused(identity)) return identity;
      const deal = store.deal(request.game, request.dealId, now());
      if (!deal) return refuse("deal-unknown");
      return { shown: shownSeats(deal), held: deal.seats.flatMap((seat, index) => (seat ? [index] : [])) };
    },
  };
}
