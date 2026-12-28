# Items the world's server keeps

For things that must be there on the next visit and hold against a changed page: a collection, a wallet, a shop, hats a
player earned. It needs the world's own score server
([share-state-and-sessions](../share-state-and-sessions/SKILL.md), Scores and saves players can't fake). A world where
nothing lasts needs none of this. *Needs an app test:* it has run in the kit's own tests, against the server on Node.

## Set it up

1. Write the items once, in the server's `src/world/items.ts`, and copy the file unchanged to `page/src/world/items.ts`;
   `npm run check:world` in the server's folder holds the two together. It imports from `altspacevr-kit/math` only.
2. Deploy the server, then publish the page with `wireServerItems(scene, { url, name: "keepsakes", ...ITEMS.keepsakes })`
   (`altspacevr-kit/features`).

```ts
import { type ItemPlace, type ServerKept, slotsOf } from "altspacevr-kit/math";

const purse = (holder: string): ItemPlace => ({ holder, container: "purse" });
const bag = (holder: string): ItemPlace => ({ holder, container: "bag" });

export const ITEMS: Readonly<Record<string, ServerKept>> = {
  keepsakes: {
    rules: { kinds: { coin: {}, straw_hat: { most: 1 } }, containers: { bag: { slots: 12 }, purse: {}, shelf: {} } },
    shared: ["shop"],
    starts: { me: { purse: [{ kind: "coin", count: 60 }] }, shop: { shelf: [{ kind: "straw_hat", count: 20 }] } },
    partners: { give: "to" },
    actions: {
      buyHat: ({ by }) => [
        { do: "take", from: purse(by), kind: "coin", count: 50 },
        { do: "move", from: { holder: "shop", container: "shelf" }, kind: "straw_hat", count: 1, to: bag(by) },
      ],
      give: ({ by, details }) => [{ do: "move", from: bag(by), slot: Number(details.slot), to: bag(String(details.to)) }],
    },
  },
};
```

- The player who asks is always the holder `OWN_HOLDER` (`"me"`), as on their own page. A world that began with
  `wireOwnItems` moves here with the same rules and actions.
- `starts` is given once, on a player's first visit.
- **`shared`** names holders of the world's own, such as a shop with limited stock. Every player reads them, in every
  room at once.
- **`partners`** is for an action between two players: which of its details names the other's account. `account()` on
  the other player's page gives it; that page says it to the room, in user state for instance. Someone who has never
  opened these items can't be named.

## Write actions that hold

A page can call any action at any time with any details, so the action is the whole defence.

- **An action that gives something needs a reason the server can see:** a price paid, something used up, time passed.
  The server doesn't know where a player stands or whether they won. `pickUp` with nothing but a kind in its details
  hands out whatever a changed page names.
- **Limit by time.** `now` is the server's clock. Keep the last time as an item's data and refuse until enough has
  passed: 10 coins a day, a spot that refills after an hour.
- **A result players can prove** comes from the server's own replay of a run, and anything else a page or a host
  reports is its word alone, so what it earns stays small and limited by time.
- **With a partner, only give.** The action can read and change both players' things, so one that takes from the
  partner takes without asking them. For a swap, the first player moves their item to a container for offers with the
  price in its data, and the other's action takes it from there and pays.
- `owner` is true for the world's owner, by the app's word, for restocking a shop.
- No random numbers: the page would show one result and the server keep another.

## What differs on the page

- `act` refuses with `notReady` until the server's first answer. Listeners given to `subscribe` hear nothing before it,
  so show the menu as loading.
- The player sees what an action does at once, except one with a partner, which shows when the server has answered.
  Either way `onAction` says how it ended; `refused` is set when the server turned it down.
- `change` and `reset` do nothing here. Everything goes through an action.
- Another player's gift, or the same account on a second device, shows after the next answer or `refresh()`. When the page turns
  down a press from a copy over 5 seconds old, it fetches a new one by itself, so the next press goes by that. Send a
  one-shot after a gift and let the other page call `refresh()`.
- The first ask goes at once and what follows within two seconds goes up as one request. A lost answer is asked for again and counted once. When the server
  stays silent, the page puts back what it showed, says so through `onAction` and tries for a fresh copy by itself, as it does while
  the space is still loading.
- SDK Play mode has no role token, so nothing arrives there. Try the menu with `wireOwnItems({ ...ITEMS.keepsakes })`;
  shared holders work in it, partners don't.

## Look after it

- A kind the world drops stays with whoever has it, so a changed list takes nothing away.
- `POST /items/forget` with the account drops everything kept for one player. The server's README has it, with the
  limits and what a backup covers.
- Play credits staked against the house stay in `creditLedger`, with no exchange either way.

## Check it

Leave and come back: everything is there. Two players buy the last hat at once: one gets it, the other keeps their
coins. Cut the connection in the middle of a purchase and join again: paid once or not at all. Open the world on two
devices with one account and buy on both.
