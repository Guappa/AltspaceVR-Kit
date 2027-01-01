---
name: make-an-inventory
description: "Use when players carry, collect, use, equip, trade or drop things in a world or game: a backpack, bag, hotbar or equipment slots, chests and ground items, stackable items, consumables such as potions and ammo, a wallet with several currencies, item categories and carry limits, a shop with limited stock, selling back to a merchant, stalls where players sell to each other, or a collection kept between visits. Also when two players both get the same item, items double or vanish after a trade, a used item is used twice, or a dropped item isn't there for late joiners. Asked as: an inventory system for my game, pick up and drop weapons, open a chest with loot inside, wear a hat from the backpack."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-28"
---

# Make an inventory

The kit keeps the count of who holds what and lets nothing double or vanish. What an item is, does, costs and looks like
is the world's own: there is no menu, shop, crafting or spawning in it. *Needs an app test:* it has run only in the
kit's own tests, with a pretend room.

An item players keep in the app's own inventory and take to any world is something else:
[build-inventory-objects](../build-inventory-objects/SKILL.md).

## Choose who keeps the items

| Who | Use it for | Call (`altspacevr-kit/features`) |
| --- | --- | --- |
| The player's own page | Things only that player has and nobody competes for: a solo game, a collection, one visit | `wireOwnItems({ rules, actions, starts })` |
| The room's host | Anything players take from each other or see on each other: a round, chests, trading | `wireRoomItems(scene, store, room, { path, tag, rules, actions, starts })` |
| The world's own server | Things that last between visits and must hold against a changed page: a collection, a wallet, a shop | `wireServerItems(scene, { url, name, ...ITEMS.name })`: [server-kept.md](server-kept.md) |

- The first two need no server. All three take the same rules and actions and give the same calls, so a world can start
  on one and move to another.
- One world may use several: a round's gear with the host, each player's collection on the server.
- The types and pure helpers (`ItemRules`, `slotsOf`, `countOf`, `roomFor`, `packHoldings`) come from `altspacevr-kit/math`.
- What the host keeps lasts as long as the room and every page can read it, so it holds no secrets. Don't put a hidden
  card or an unopened prize in it.
- To keep items for the next visit where cheating doesn't matter, save `packHoldings(items.holdings())` from `wireOwnItems` with the world's other
  progress and wire with `starts: readHoldings(saved) ?? {}` ([share-state-and-sessions](../share-state-and-sessions/scores-and-saves.md),
  Saves the server checks). It keeps items of kinds the world has since dropped, so a changed item list takes nothing away.
- In a room `starts` is the same on every page, never one player's save. What a player brings along from a save is the
  host's to add, with `items.change`, once per round or visit.

## Describe the items

```ts
const rules: ItemRules = {
  kinds: {
    potion: { most: 5, categories: ["supply"], heals: 25 },
    launcher: { most: 1, categories: ["tool"], model: "Launcher" },
    straw_hat: { most: 1, categories: ["head"], model: "Straw hat" },
    coin: { categories: ["money"] },
  },
  containers: {
    backpack: { slots: 12, mostOf: { potion: 10 } },
    head: { slots: 1, accepts: ["head"] },
    purse: { accepts: ["money"] },
    chest: { slots: 20 },
    ground: {},
  },
};
```

- **A kind** says how many share a slot (`most`, any number when left out) and its categories. Add any other detail the
  world wants beside them, such as a name, a picture or what it heals.
- **A container** is a named set of slots: a backpack, a hotbar, one equipment slot, a chest, the ground. `slots`,
  `accepts` and `mostOf` limit it; leave out what doesn't matter.
- **A holder** has containers: a player by their uid, or a name of the world's own for a chest. On the player's own page
  the holder is always `OWN_HOLDER`.
- **Equipped** is a container too. Wearing the hat moves it from `backpack` to `head`.
- **A currency** is a kind in a container of its own, as many of them as the world likes. Coins staked and won against
  the house, or balances that must hold against cheats, are the server's `creditLedger`
  ([share-state-and-sessions](../share-state-and-sessions/SKILL.md)); keep the two apart and never exchange them.
- **Data** sets one item apart from others of its kind: rounds left, wear, an engraved name. Only items with equal data
  share a slot.

## Write the actions

A player's page can only ask for an action by name. The action answers with changes, or with why not in words for the
player.

```ts
const CHESTS = ["chest-1", "chest-2"];
const backpack = (holder: string) => ({ holder, container: "backpack" });
const actions: ItemActions = {
  drink: ({ by }) => [{ do: "take", from: backpack(by), kind: "potion", count: 1 }],
  wear: ({ by, details }) => [{ do: "swap", from: backpack(by), slot: Number(details.slot), to: { holder: by, container: "head" }, toSlot: 0 }],
  open: ({ by, details }) =>
    CHESTS.includes(String(details.chest)) && isBeside(by, String(details.chest))
      ? [{ do: "moveAll", from: { holder: String(details.chest), container: "chest" }, to: backpack(by) }]
      : { refuse: "Step closer to the chest." },
};
const items = await wireRoomItems(scene, store, room, { path: "game.items", tag: "game-items", rules, actions });
const answer = items.act("drink");
if (!answer.sent) showMessage(answer.explanation);
```

- The changes are `add`, `take`, `move`, `swap`, `moveAll` and `alter` (new data). A list of them happens whole or not at
  all, across holders too: a trade, a purchase or a recipe is one list.
- An action runs on the asking page, which shows the result at once, and again on the host, which decides. So it works
  only from what it is given and from what every page knows, with no random numbers.
- **Check `details`.** A changed page sends what it likes: is the player near the chest, does that slot hold what they
  meant, may they take from that holder? Compare a holder they name with the world's own list, as `CHESTS` does here, or
  one player empties another's backpack.
- Buying, selling back to a merchant and a stall players run: [trading.md](trading.md) has the actions.
- To pick up only what fits, move `roomFor(rules, holdings, place, item)` of it.
- Random contents are the host's to add with `items.change([...])`, or the same on every page from a shared seed
  ([run-game-rounds](../run-game-rounds/SKILL.md), Draws).
- A rapid tool doesn't ask for every shot. Let the page count and ask once per magazine, or let the host take the rounds
  with `items.change` as it handles the shots.

## Show it

- `items.subscribe(holdings => ...)` tells what everyone holds at once and on every change. Draw the menu, and anything
  that stays (a hat worn, things on the ground), from this alone, so late joiners get it right.
- `items.onAction(({ by, action, details, refused }) => ...)` tells of an action once it is done: play the
  sound, heal the player. The player who asked always hears it; in a crowd acting at once another page can miss one, so
  nothing that stays may hang on it. `refused` is set only on the page of the player who asked, when the host turned down what
  their page had allowed: tell them, as the item they saw has gone back. Players who join later don't hear
  old actions.
- Build the menu as any other ([write-the-page-script](../write-the-page-script/SKILL.md)).

### An item that lies in the world

A thing on the ground that everyone sees: each page makes its own copy from what the `ground` container holds. The place
goes into the item's data.

```ts
const GROUND = { holder: "ground", container: "ground" };
// in actions
drop: ({ by, details, holdings }) => {
  const slot = Number(details.slot);
  const stack = slotsOf(holdings, backpack(by))[slot];
  const { at } = details;
  if (!stack || !isPointNear(by, at)) return { refuse: "You can't drop that here." };
  const { kind, count, data } = stack;
  return [{ do: "take", from: backpack(by), slot }, { do: "add", to: GROUND, kind, count, data: { at, data } }];
},
pickUp: ({ by, details, holdings }) => {
  const slot = Number(details.slot);
  const stack = slotsOf(holdings, GROUND)[slot];
  if (!stack || stack.kind !== details.kind) return { refuse: "Someone else picked it up." };
  const { at, data } = stack.data as Dropped;
  if (!isPointNear(by, at)) return { refuse: "Step closer to it." };
  return [{ do: "take", from: GROUND, slot }, { do: "add", to: backpack(by), kind: stack.kind, count: stack.count, data }];
},
```

```ts
const lying = new Map<string, Promise<BS.GameObject>>();
items.subscribe((holdings) => {
  const wanted = new Map(slotsOf(holdings, GROUND).flatMap((stack, slot) => (stack ? [[JSON.stringify([slot, stack]), { stack, slot }] as const] : [])));
  for (const [key, copy] of lying) if (!wanted.has(key)) {
    lying.delete(key);
    void copy.then((object) => object.Destroy());
  }
  for (const [key, { stack, slot }] of wanted) if (!lying.has(key)) lying.set(key, showOnGround(stack, () => items.act("pickUp", { slot, kind: stack.kind })));
});
```

- `showOnGround` is the world's: `scene.Instantiate` of the kind's model at `at`, and a click on it that calls the
  function it is given ([cloning objects](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)).
- An item that is thrown or stands in for a real grabbed tool is a Spawner Object's copy, moved by the app and not the
  page. The inventory then holds only whether the player has one
  ([make-grabbables-and-seats](../make-grabbables-and-seats/SKILL.md)).

### An item on the player

A hat, a badge or a tool on the hand: the wearer's page attaches it, and the app shows it to the others. Clothes
that bend with the body and fit different avatars are [dress-avatars](../dress-avatars/SKILL.md).

```ts
let worn: string | null = null;
items.subscribe((holdings) => {
  const uid = room.me();
  const kind = uid ? (slotsOf(holdings, { holder: uid, container: "head" })[0]?.kind ?? null) : null;
  if (kind === worn) return;
  if (worn) void wearables[worn]?.Detach("me");
  if (kind) void wearables[kind]?.Attach("me");
  worn = kind;
});
```

- `wearables` holds one `AttachedObject` per kind, on objects that are in the scene, made with `autoSync: true`; the
  component's settings are on its
  [SDK page](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md).
- Other players' copies of that same object move to the wearer, so two players wearing one kind need an object each: put
  as many in the scene as can be worn at once and give each player their own, by their number in the round for instance.
- What to do with an object already on a player is in [write-the-page-script](../write-the-page-script/SKILL.md).

## In a round

- On the host, at the start of a round: `items.reset()` puts everything back to `starts`, then `items.change([...])` hands
  out the starting kits. Both do nothing on other pages.
- A player who is out or has left still holds their things until the host moves them: one
  `{ do: "moveAll", from: { holder: uid }, to: chest }` leaves everything they had to be found. Do it when the round says
  they are out ([run-game-rounds](../run-game-rounds/SKILL.md)). The container must have room, or nothing moves.
- Reset with the rest of the game when an empty room is joined again.

## Know the limits

- All the room's items share one space-state value, which the app caps
  ([limits](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)). That is room for a few
  hundred stacks, fewer with long names or data. The kit warns when it is nearly full and then refuses what would add
  more. Add a chest's contents when it is first opened rather than all of them at the start, and keep names short.
- A request's `details` are short: send a slot or a name, never the item.
- A player's asks go to the host one after the other. Their own page shows them all at once meanwhile.
- When no host answers in time, what was asked goes back and `onAction` says so.

## Check it

With several players ([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)): two take the same thing in the
same moment, one gets it and the other hears why; a full backpack refuses and nothing is lost; someone joins late and
sees the ground and what others wear; the host leaves during a trade; the next round starts clean.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)
- [javascript-api/user-multiplayer.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/user-multiplayer.md)
- [components/vr-interaction.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)
