# Shared state in the page

## Keys and leaves

- Every dotted part of a key, and every member name of an object written to one, has a length limit, tighter for
  characters the app encodes, and the app refuses a key past it ([scene API](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md), Limits). A part
  built from a player's id or a name can pass it (an id spelled out character by character did), so build such a part
  with the kit's `keyPart`, which keeps text that fits and turns longer text into the same short hash on every page,
  and carry the original in the value. The kit's store refuses a key past the limits before the app does, with a
  console line naming the key and the part, so Play mode catches it too.
- JSON space state keeps an object as its leaves: `SpaceStateSet("board.Slot1", { piece, tier })` arrives in the
  `space-state` event as `board.Slot1.piece` and `board.Slot1.tier`, never as `board.Slot1`. A watcher on the object's own path
  hears nothing (a plain number works, which hides the bug), so keep the leaves and rebuild a watched path's object
  from every leaf under it, and clear them all on a `full` snapshot.
- Every leaf comes as its own event, and `SpaceStateSet` on a path that holds a value first deletes each old leaf, one
  event each: an upgrade passes through an empty object and a number through a missing one. Act on a path only once its
  burst has settled (a short timer reset by each change, about 80 ms), or an upgrade reads as a sale and a new build.

## Joiners and settings

- Effects that mark a change (a build animation, a sound) play only for changes that arrive live, never for what the
  first read or a `full` snapshot hands a joiner (one comes again after a reconnect), or everyone joining watches every tower go up again.
- A setting that changes how a shared game plays (a difficulty, a scale) goes into the same state value as the phase it
  applies to, written once when that phase begins, so every client and a late joiner read one value and it can't shift
  mid-round. A write that only changes the setting must not replay the phase's start effects: skip a live write whose
  phase, round and start time match the current ones.
- A setting a player keeps on their device (a volume, a colour, a comfort choice) goes through the kit's
  `savedChoices` (sliders' `rememberAs` and `comfortSettings` already do): each choice is saved with the world's
  default it was chosen against, so a default the world changes reaches every player who never chose that field, and
  a choice stands only while its default does. A field whose meaning changes while its default stays (a colour that
  now means another part of the room) gets the next settings version in `resetAt`, which drops saves of it from older
  versions and keeps the player's other choices.

## Draws everyone shares

- A draw every player shares for a day (a daily puzzle, the day's route) seeds from the UTC date (the kit's
  `dailySeed`), so a device clock off by minutes disagrees only round midnight. A draw only the host makes and then shares (a raffle, dealing a deck) comes from the platform's crypto
  source without bias (`fairRandomInt`, `shuffled`): `Math.random()` is no crypto source, and a crypto word taken
  `% n` favours the low numbers. A draw every page works out from one shared seed is in
  [run-game-rounds](../run-game-rounds/SKILL.md), Draws.
