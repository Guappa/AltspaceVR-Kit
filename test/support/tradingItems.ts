import {
  type Holdings,
  type ItemChange,
  type ItemPlace,
  type ItemStack,
  type ServerKept,
  sameStoredValue,
  slotsOf,
} from "../../src/math/index.ts";

interface Offer {
  price: number;
  // what the item carried before it was put up
  data?: ItemStack["data"];
}

const PRICES = new Map([["straw_hat", { costs: 50, sellsFor: 20 }]]);
const MOST_ASKED = 10_000;
const STALL_SLOTS = 3;
export const SHELF: ItemPlace = { holder: "shop", container: "shelf" };
export const bag = (holder: string): ItemPlace => ({ holder, container: "bag" });
export const purse = (holder: string): ItemPlace => ({ holder, container: "purse" });
export const stall = (holder: string): ItemPlace => ({ holder, container: "stall" });

// a slot of its own for each offer, as equal ones would share a slot and sell as one
const freeStallSlot = (holdings: Holdings, holder: string): number | undefined =>
  [...Array(STALL_SLOTS).keys()].find((slot) => !slotsOf(holdings, stall(holder))[slot]);
const offStall = (holder: string, slot: number, { kind, count, data }: ItemStack, to: ItemPlace): ItemChange[] => [
  { do: "take", from: stall(holder), slot },
  { do: "add", to, kind, count, data: (data as Offer).data },
];
function isOfferSeen({ kind, count, data }: ItemStack, seen: Readonly<Record<string, unknown>>): boolean {
  const offer = data as Offer;
  return (
    kind === seen.kind &&
    count === seen.count &&
    offer.price === seen.price &&
    sameStoredValue(offer.data ?? null, seen.data ?? null)
  );
}
// everything on a stall, as the items were before
export const clearedStall = (holdings: Holdings, holder: string, to: ItemPlace): ItemChange[] =>
  slotsOf(holdings, stall(holder)).flatMap((stack, slot) => (stack ? offStall(holder, slot, stack, to) : []));

// The merchant and the stall of the make-an-inventory skill (trading.md).
export const TRADING: ServerKept = {
  rules: {
    kinds: { coin: {}, arrow: {}, straw_hat: { most: 1 } },
    containers: { bag: { slots: 2 }, purse: {}, stall: { slots: STALL_SLOTS }, shelf: {} },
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
    sell: ({ by, details, holdings }) => {
      const slot = Number(details.slot);
      const kind = slotsOf(holdings, bag(by))[slot]?.kind;
      const price = PRICES.get(String(details.kind));
      if (!price || kind !== details.kind) return { refuse: "The shop can't buy that." };
      return [
        { do: "move", from: bag(by), slot, count: 1, to: SHELF },
        { do: "add", to: purse(by), kind: "coin", count: price.sellsFor },
      ];
    },
    offer: ({ by, details, holdings }) => {
      const slot = Number(details.slot);
      const price = Number(details.price);
      const stack = slotsOf(holdings, bag(by))[slot];
      if (!stack) return { refuse: "There is nothing in that slot." };
      if (!Number.isInteger(price) || price < 1 || price > MOST_ASKED) return { refuse: `Ask from 1 to ${MOST_ASKED} coins.` };
      const toSlot = freeStallSlot(holdings, by);
      if (toSlot === undefined) return { refuse: "Your stall is full." };
      const { kind, count, data } = stack;
      return [
        { do: "take", from: bag(by), slot },
        { do: "add", to: stall(by), toSlot, kind, count, data: { price, data } },
      ];
    },
    takeBack: ({ by, details, holdings }) => {
      const slot = Number(details.slot);
      const stack = slotsOf(holdings, stall(by))[slot];
      return stack ? offStall(by, slot, stack, bag(by)) : { refuse: "It has been sold." };
    },
    buyFrom: ({ by, details, holdings }) => {
      const seller = String(details.seller);
      const slot = Number(details.slot);
      const stack = slotsOf(holdings, stall(seller))[slot];
      if (!stack || !isOfferSeen(stack, details)) return { refuse: "That offer has changed. Look again." };
      const { price } = stack.data as Offer;
      return [
        { do: "move", from: purse(by), kind: "coin", count: price, to: purse(seller) },
        ...offStall(seller, slot, stack, bag(by)),
      ];
    },
  },
};
