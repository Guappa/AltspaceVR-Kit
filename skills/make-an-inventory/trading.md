# Buy, sell and trade

A purchase is one list of changes, so the price and the item change hands together or not at all. These actions work the
same with the room's host and with the world's server as keeper ([SKILL.md](SKILL.md), Choose who keeps the items). The
goods, prices and menus are the world's. *Needs an app test:* the example has run in the kit's own tests with both keepers.

```ts
import { type ItemActions, type ItemPlace, type ItemStack, slotsOf } from "altspacevr-kit/math";

interface Offer {
  price: number;
  // what the item carried before it was put up
  data?: ItemStack["data"];
}

const PRICES = new Map([["straw_hat", { costs: 50, sellsFor: 20 }]]);
const MOST_ASKED = 10_000;
const SHELF: ItemPlace = { holder: "shop", container: "shelf" };
const bag = (holder: string): ItemPlace => ({ holder, container: "bag" });
const purse = (holder: string): ItemPlace => ({ holder, container: "purse" });
const stall = (holder: string): ItemPlace => ({ holder, container: "stall" });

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
    return [{ do: "take", from: bag(by), slot }, { do: "add", to: stall(by), kind, count, data: { price, data } }];
  },
  takeBack: ({ by, details, holdings }) => {
    const slot = Number(details.slot);
    const stack = slotsOf(holdings, stall(by))[slot];
    if (!stack) return { refuse: "It has been sold." };
    const { kind, count } = stack;
    return [{ do: "take", from: stall(by), slot }, { do: "add", to: bag(by), kind, count, data: (stack.data as Offer).data }];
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
};
```

The rules need the containers `bag`, `purse`, `stall` and `shelf`; `slots` on `stall` says how many offers a player has up at once.

## A merchant

- The page names a kind and never a price. The prices stand beside the actions, where the menu reads them too.
- Pay less for an item than it costs, or players earn coins by buying and selling in a circle.
- What is sold goes on the shelf for the next buyer. For a merchant who doesn't resell, `take` the item instead of moving it.
- Here the merchant's coins never run out. For one with a limited till, `move` the coins from a purse of the shop's own
  instead of adding them. Its refusal then says that something is short, so check the till first and say it is the shop's.

## A stall players run

- The seller moves an item to their own `stall` container with the price in its data, so it is out of their bag and
  can't be sold twice. The buyer's action takes it from there and pays.
- The buyer's page sends the kind, count and price its player saw, and the action refuses when the offer isn't that any
  more. Without it a seller could swap the item or raise the price just before the press.
- **With the room's host,** `seller` is the seller's uid and every page sees every stall. A seller who has left still
  has theirs: clear it as for any player who left ([SKILL.md](SKILL.md), In a round).
- **With the server,** `seller` is the seller's `account()`. Name it in the definition with
  `partners: { buyFrom: "seller" }` and list `shared: ["shop"]` for the merchant. A page gets nobody else's things from
  the server, so the seller's page shows its stall and account to the room, in user state for instance. That is only a
  picture: the server goes by what the stall really holds. After a sale the buyer's page sends the seller a one-shot, and the seller's page
  calls `refresh()` to see the coins.

## Check it

Two players buy the last hat at once: one gets it, the other keeps their coins. Buy with too few coins and with a full
bag: nothing changes. Sell the only hat twice quickly: paid once. Take an offer back while someone buys it: it ends up
with one of them, and the coins fit.
