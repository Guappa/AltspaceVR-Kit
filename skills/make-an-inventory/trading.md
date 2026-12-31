# Buy, sell and trade

A purchase is one list of changes, so the price and the item change hands together or not at all. These actions work the
same with the room's host and with the world's server as keeper ([SKILL.md](SKILL.md), Choose who keeps the items). The
goods, prices and menus are the world's. *Needs an app test:* the example has run in the kit's own tests with both keepers.

```ts
import { type Holdings, type ItemActions, type ItemChange, type ItemPlace, type ItemStack, sameStoredValue, slotsOf } from "altspacevr-kit/math";

interface Offer {
  price: number;
  // what the item carried before it was put up
  data?: ItemStack["data"];
}

const PRICES = new Map([["straw_hat", { costs: 50, sellsFor: 20 }]]);
const MOST_ASKED = 10_000;
const STALL_SLOTS = 3;
const SHELF: ItemPlace = { holder: "shop", container: "shelf" };
const bag = (holder: string): ItemPlace => ({ holder, container: "bag" });
const purse = (holder: string): ItemPlace => ({ holder, container: "purse" });
const stall = (holder: string): ItemPlace => ({ holder, container: "stall" });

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
    kind === seen.kind && count === seen.count && offer.price === seen.price && sameStoredValue(offer.data ?? null, seen.data ?? null)
  );
}
// everything on a stall, as the items were before
const clearedStall = (holdings: Holdings, holder: string, to: ItemPlace): ItemChange[] =>
  slotsOf(holdings, stall(holder)).flatMap((stack, slot) => (stack ? offStall(holder, slot, stack, to) : []));

const actions: ItemActions = {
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
};
```

The rules need the containers `bag`, `purse`, `stall` (its `slots` the same as `STALL_SLOTS`) and `shelf`.

Contents: [A merchant](#a-merchant), [A stall players run](#a-stall-players-run), [Check it](#check-it).

## A merchant

- The page names an item and never a price. To sell, it sends the slot the player pressed and the kind they saw there, so a
  named or worn item isn't taken in place of a plain one. The prices stand beside the actions, where the menu reads them too.
- Pay less for an item than it costs, or players earn coins by buying and selling in a circle.
- What is sold goes on the shelf for the next buyer. For a merchant who doesn't resell, `take` the item instead of moving it.
- Here the merchant's coins never run out. For one with a limited till, `move` the coins from a purse of the shop's own
  instead of adding them. Its refusal then says that something is short, so check the till first and say it is the shop's.

## A stall players run

- The seller moves an item to their own `stall` container with the price in its data, so it is out of their bag and
  can't be sold twice. The buyer's action takes it from there and pays.
- The buyer's page sends the kind, count, price and data its player saw, and the action refuses when the offer isn't that
  any more. Without it a seller could swap a full launcher for an empty one, or raise the price, just before the press.
  A request's details are short, so keep an item's data short too.
- **With the room's host,** `seller` is the seller's uid and every page sees every stall. A seller who has left still
  has theirs. The host clears it with `items.change(clearedStall(items.holdings(), uid, chest))` before it moves the rest
  ([SKILL.md](SKILL.md), In a round): a plain `moveAll` would leave the offer's price on the item.
- **With the server,** `seller` is the seller's `account()`. Name it in the definition with
  `partners: { buyFrom: "seller" }` and list `shared: ["shop"]` for the merchant. A page gets nobody else's things from
  the server, so the seller's page shows its stall and account to the room, in user state for instance. That is only a
  picture: the server goes by what the stall really holds. After a sale the buyer's page sends the seller a one-shot, and the seller's page
  calls `refresh()` to see the coins.

## Check it

Two players buy the last hat at once: one gets it, the other keeps their coins. Buy with too few coins and with a full
bag: nothing changes. Sell the only hat twice quickly: paid once. Take an offer back while someone buys it: it ends up
with one of them, and the coins fit.
