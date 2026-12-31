---
name: run-game-rounds
description: "Use when a world plays in rounds: players join, teams or roles are dealt (secret roles or open teams), players are put out, a side wins and the next round opens. Also when a round stalls with only spectators left. Covers random picks that come out the same for everyone (loot spots, spawn points, a map or event each round), and separate places for the lobby, teams and eliminated players so they can't talk to each other. Asked as: deal teams at random, a hidden role only its player sees, move eliminated players to a lobby."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-27"
---

# Run game rounds

Three parts that work alone or together, all in `altspacevr-kit`: rounds, draws and player groups. *Needs an app test:*
all three have run only in the kit's own tests, with a pretend room.

## Rounds

- A world set up on altvr.app to be played in matches already has a roster and a start
  ([matches](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/matches.md)); use those, and `wireRounds` only for the roles, the
  players put out and the result inside a match. In a world anyone can walk into, `wireRounds` runs all of it.
- `wireRounds(scene, store, room, { path, tag, roles })` (`altspacevr-kit/features`) keeps one record the host decides:
  `waiting`, `gathering` once enough have joined, `playing`, then `result`. Joining is a player's own press, for each
  round anew, and a press during a round waits for the next one. A late joiner sees the round as it is, and a new host
  carries it on.
- **The roles make the game.** A role takes a `count`, a number or a function of how many play; roles without one share
  the remaining players evenly. `side` groups roles that win together, and `knownTo` says who sees a role before the
  result: its player, its side or everyone.

  | Use | Roles |
  | --- | --- |
  | Two even teams | `red` and `blue`, no count, known to everyone |
  | One player against the rest | `seeker` with a count of 1, `hider`, known to everyone |
  | A hidden role | `spy` with a count that grows with the players, `crew`, known to self |
  | Everyone for themselves | one role, `racer`, and a `decide` of the world's own |

- **The world says who won.** `decide(round)` answers with the winning side, with `winner: null` for a draw, or `null` to
  play on. Left out, a round ends when one of the sides it began with is left, which suits elimination; a race, a score
  or a survival clock gives its own, with `roundSeconds` and `timeUp` for a time limit. The host calls `putOut(uid)` when
  a player is out and `finish(verdict)` for an end nothing else covers.
- Players who join under the same party name get the same role and count as one toward the minimum, for friends who
  want to stay together or a role shared by two. A party too large to leave room for the others needed waits.
- **Show only what `view()` gives.** It leaves out roles this page's player isn't to know, while `roleOf(uid)` gives the
  true one for rules the page runs. The record itself reaches every page, so a changed page can read it. That is fine
  among friends; roles that must hold against a cheat are dealt by a server
  ([build-a-board-game](../build-a-board-game/SKILL.md), hidden hands).
- Bots can take the places left over: `bots: { names, fillTo }` deals them roles like anyone, up to `fillTo` in all. They
  don't count toward `minPlayers`, are put out with `putOut(botUid(name))`, and once every person is out the round ends as if time were up.
  What walks and thinks for them is [add-bot-players](../add-bot-players/SKILL.md).
- Say a role in words and a shape as well as a colour, and let the owner start with fewer players (`ownerMinPlayers`) to
  try the game alone.
- What players carry in a round, and what they leave behind when they are out, is
  [make-an-inventory](../make-an-inventory/SKILL.md).
- A round isn't a table: turns and seats are in [build-a-board-game](../build-a-board-game/SKILL.md).

### Check the end of a round

- In a walk-in game, leave only spectators in the room. Count the players still in play, not everyone present.
  Check that the round ends or resets as intended. Reconnect at the end and check the result, controls and next
  spawn. A player joining during play waits for the next round with `wireRounds`; test
  [admission separately](../test-multiplayer-locally/SKILL.md).
- For a timed objective, send a valid action just before the deadline. Then deliver a late action after the
  deadline and replay it in the next round. Check the host's decision against the round ID and its clock:
  the settled result must not change and the old action must not score in the new round.

## Draws

- `drawn(seed, name, items, count, fits)` (`altspacevr-kit/math`) picks from any list: loot spots, spawn points, prizes, the
  map or event of a round, who goes first. Every page that has the seed gets the same picks, so nothing but the seed is
  shared. A round's `seed` is there for it.
- Give each draw a name of its own. A draw added or changed later then never moves another's results.
- `fits(item, taken)` turns a pick down beside those already taken: one per area, a least distance between two, never two
  of a kind. It can leave fewer than `count`, so give the list enough to choose from.
- Order the list the same way on every page (by name, never by when things loaded), and draw once per round, not per press.
- Anyone who reads the seed can work the picks out. A pick that must stay secret until it is found is the host's to
  answer, one request at a time.

## Player groups

- Players who shouldn't hear each other stand far apart: a lobby and an arena, two teams' rooms, a stage and its
  backstage, the players who are out. Voices fade with distance, and
  [scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md) say how far they carry and what changes that. Megaphones carry
  farther, on a setting of their own, and so does a walkie-talkie two friends turn on, which the world can't switch off: tell
  the creator of a hidden-role game.
- `wirePlayerGroups(scene, { groups, arrivesIn, earshotMetres })` (`altspacevr-kit/features`) moves this page's player with
  `put(name)`: the place, the respawn point and the settings that hold there, behind a `travelVeil` where one is given.
  Without the respawn point a fall or a respawn would put them back among the others. Call it from the round's
  `subscribe`, by the player's `standing` or side.
- Give a group a spot for each player the room holds, or fewer and pass `put` a spot of the player's own, such as
  `me.number - 1` in a round, so no two land in one place. Name the same settings in all of them, as a setting
  left out keeps its last value.
- Pass `earshotMetres`, how far a voice carries plus how far players walk from their spots, and the kit names any two
  groups closer than that.
- Where the world's Scripts may change physics setting is Never or Signed, the page changes no settings
  ([migrating settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/migrating.md)). Let distance do
  the separating, and let settings only add to it.
- A room that moves together, and the world setting any page needs to move players, are in
  [make-scene-transitions](../make-scene-transitions/SKILL.md).
- Let players who are out watch: a screen fed by a camera in the arena, or the score.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [javascript-api/matches.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/matches.md)
- [javascript-api/scene-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
- [settings/migrating.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/settings/migrating.md)
