import { type ItemPlace, type ItemStack, type ServerKept, slotsOf } from "../../src/math/index.ts";

interface Offer {
  price: number;
  data?: ItemStack["data"];
}

const PRICES = new Map([["straw_hat", { costs: 50, sellsFor: 20 }]]);
const MOST_ASKED = 10_000;
export const SHELF: ItemPlace = { holder: "shop", container: "shelf" };
export const bag = (holder: string): ItemPlace => ({ holder, container: "bag" });
export const purse = (holder: string): ItemPlace => ({ holder, container: "purse" });
export const stall = (holder: string): ItemPlace => ({ holder, container: "stall" });

// The merchant and the stall of the make-an-inventory skill (trading.md).
export const TRADING: ServerKept = {
  rules: {
    kinds: { coin: {}, straw_hat: { most: 1 } },
    containers: { bag: { slots: 2 }, purse: {}, stall: { slots: 3 }, shelf: {} },
  },
  shared: ["shop"],
  starts: {
    me: { purse: [{ kind: "coin", count: 60 }] },
    shop: { shelf: [{ kind: "straw_hat", count: 1 }] },
  },
  partners: { buyFrom: "seller" },
  actions: {
    buy: ({ by, details }) => {
      const kind = String(details.kind);
      const price = PRICES.get(kind);
      if (!price) return { refuse: "The shop doesn't sell that." };
      return [
        { do: "take", from: purse(by), kind: "coin", count: price.costs },
        { do: "move", from: SHELF, kind, count: 1, to: bag(by) },
      ];
    },
    sell: ({ by, details }) => {
      const kind = String(details.kind);
      const price = PRICES.get(kind);
      if (!price) return { refuse: "The shop doesn't buy that." };
      return [
        { do: "move", from: bag(by), kind, count: 1, to: SHELF },
        { do: "add", to: purse(by), kind: "coin", count: price.sellsFor },
      ];
    },
    offer: ({ by, details, holdings }) => {
      const slot = Number(details.slot);
      const price = Number(details.price);
      const stack = slotsOf(holdings, bag(by))[slot];
      if (!stack) return { refuse: "There is nothing in that slot." };
      if (!Number.isInteger(price) || price < 1 || price > MOST_ASKED) return { refuse: `Ask from 1 to ${MOST_ASKED} coins.` };
      const { kind, count, data } = stack;
      return [
        { do: "take", from: bag(by), slot },
        { do: "add", to: stall(by), kind, count, data: { price, data } },
      ];
    },
    takeBack: ({ by, details, holdings }) => {
      const slot = Number(details.slot);
      const stack = slotsOf(holdings, stall(by))[slot];
      if (!stack) return { refuse: "It has been sold." };
      const { kind, count } = stack;
      return [
        { do: "take", from: stall(by), slot },
        { do: "add", to: bag(by), kind, count, data: (stack.data as Offer).data },
      ];
    },
    buyFrom: ({ by, details, holdings }) => {
      const seller = String(details.seller);
      const slot = Number(details.slot);
      const stack = slotsOf(holdings, stall(seller))[slot];
      const offer = stack?.data as Offer | undefined;
      if (!stack || !offer || stack.kind !== details.kind || stack.count !== details.count || offer.price !== details.price)
        return { refuse: "That offer has changed. Look again." };
      const { kind, count } = stack;
      return [
        { do: "move", from: purse(by), kind: "coin", count: offer.price, to: purse(seller) },
        { do: "take", from: stall(seller), slot },
        { do: "add", to: bag(by), kind, count, data: offer.data },
      ];
    },
  },
};
