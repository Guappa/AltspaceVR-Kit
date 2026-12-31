# Shared progress without a host

For things players do together that only ever move one way: cleaning, digging, building up, collecting, exploring,
opening doors for good. `wireSharedProgress` (`altspacevr-kit/net`) keeps them in space state with no page in charge.
Every page merges what it hears by the same rule, so two players at once, a late joiner or a page back from a lost
connection all end on the same values.

## The rules a value can have

| Rule | What stands | Fits |
| --- | --- | --- |
| `highest` | the highest value anyone wrote | how clean a wall is, how far a bridge is built, a door opened for good (write 1) |
| `lowest` | the lowest | what is left of a sand pile, a block of ice melting |
| `total` | each player's own sum, added up | coins earned together, parts delivered, hits on a shared target |

```ts
const beach = await wireSharedProgress(scene, store, {
  path: "beach",
  feature: "The beach",
  rules: { cleaned: "highest", sand: "lowest", shells: "total" },
  onChange: () => draw(),
});
beach.reach("cleaned", "pier", 60);
beach.add("shells", 3);
beach.at("cleaned", "pier"); // undefined until someone starts on it this round
beach.total("shells");
beach.at("shells", uid); // one player's part of it, for a share or a thank-you
draw();
```

## Working with it

- **Work everything else out from the values** (the money left, whether the job is done) on every page alike. Don't
  share the outcome as a value of its own, or the two can disagree.
- **`startOver()` is the only reset.** It raises the round number, which every value carries, so a value or a new start
  from an older round loses and is written over. No clock is involved. Deleting the keys doesn't reset: a page that
  remembers them puts them back. Offer it once the job is done or behind a confirm, as it clears everyone's work.
- **An empty room keeps its progress** until the app lets it lapse, so the next player may walk into a finished game: they
  need a way to start over. Don't have the page do it for them: the room's player list fills in over the first seconds,
  so a newcomer can look alone in a full room.
- **A page never starts the game.** Nothing shared yet simply means round 0 with nothing done, so a page that starts
  early has no fresh game to write over the room's.
- **What a new round lays out** (where things are hidden) comes from `round()` through a seeded draw, so every page
  lays out the same without sharing it.
- **It waits for the room itself**, and for the player's name in it, so call it once and await it. `onChange` runs for this page's changes and the
  room's; draw once after the wait as well.
- **Share steps, not strokes.** A value going up every frame is sent as fast as the app answers, newest only. Keep it to
  a few dozen items by grouping small ones, and send whole steps (every 5 %).
- **A reward for finishing** is each page's own: note on the page that this round's was given, as a page can see the job
  finish again when it joins or comes back.

## What it doesn't suit

- Anything only one player can have: the last item, a seat, a turn, first to press. Two pages can both believe they
  got it until they hear each other.
- Values that go up and down: health, a shared purse. Two totals, earned and spent, work only if a purse briefly
  overspent by two players at once is fine.
- Anything that moves by itself, such as enemies, or that must stay secret, such as roles.
- One player on two devices at once: both add to the same total, and only the higher one stands.
- Play against cheats. Anyone can write space state, and here a false value
  stays until the next round, a false round number until the room is empty and its values have lapsed. Scores that
  matter go through the world's server.
- Progress between visits. Space state lasts only as long as the SDK's
  [Saving Data](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md) page says.

The first three need someone in charge: [SKILL.md](SKILL.md), Who runs a game.

**Needs an app test:** two players working at once, a late joiner and a dropped connection in the app.
