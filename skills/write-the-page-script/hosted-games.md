# Games one player's page runs

Contents: [The host](#the-host), [Players' requests](#players-requests), [A simulation every page runs](#a-simulation-every-page-runs), [Resets](#resets).

## The host

- Settle who runs a shared game first, as most need no host: [share-state-and-sessions](../share-state-and-sessions/SKILL.md),
  Who runs a game, has the order to try. The rest of this file is for a game that does need one, the client that
  simulates, keeps the books everyone reads and serves every player's actions; the kit's `docs/page-package.md` compares
  the ways to pick it and says what is untested in the app.
- The kit's vote (`wireRoom`) keeps the host in a space-state key. A host still in the room stays; otherwise every client
  names the first in line (the newest compatible page build, then uid order) and only that client writes it. The room's player list fills in over the first
  seconds after loading, so a client doesn't replace a recorded host until about 5 s have passed, or a newcomer takes over
  mid-game. A leaving host hands over in `user-leaving`, and the last player out resets the game there; a crash fires
  neither, so the next election and a stale game left behind must both be handled. A chosen client may never write (a
  player still on an older copy of the world, a stalled page), so any client that still sees no host present a few
  seconds after an election claims it; the last write wins and everyone follows the key. Log every host change, as it's
  the first thing to read when presses do nothing. Space state outlives the visit (see the SDK's
  multiplayer overview), so a game left behind is still there for the next arrival: the kit's alive stamp tells a
  left-behind game from a running one (a stamp older than the two-minute resume window, longer than a host's reload
  for a new version), and an arrival alone resets it.
- A page reload (`location.reload()`) reloads the whole space, not the page: the app leaves the room, reloads the
  instance and keeps the loading cage shut, so the player can't walk and lands low. So a page never reloads itself: one
  that sees a newer upload tells its player to rejoin (after the game, when the newer build can share it) and plays on.
- A host can also stay in the room and stop: a stalled page or a headset taken off keeps the player listed while their
  page stops running. Have the host send a heartbeat (its snapshot, under A simulation every page runs, or a tiny one-shot between rounds) and let
  the others take over after about 5 s without one, the next uid first and each after it a few seconds later. A page
  counts that silence only while it was running itself (checks far apart mean it was the one stalled), or a player
  waking from a stall takes the game from a healthy host; a host waking from a long stall rereads the host key first.
- A leaving host's page can close before it writes the key, then come back to its own name and host too. So its
  successor writes it as well, and a page loading to its own name follows the host it hears (`wireRoom` does both).
- A host whose connection hangs, or that drops out of the others' player list for a few seconds, runs on beside the one
  the room chose. `wireRoom` ends that within about 13 seconds of its return, on either one's game, but writes outside
  `guardOwned` stand whoever made them, so guard every record the host keeps.
- A host election of your own numbers every host: a claim writes the claimer's uid and an epoch one higher than any
  seen, the host stamps it on every message, and pages ignore an older one, or the current one from another uid than the
  key names ([fencing tokens](https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html)).
- Which player this page is comes from the kit's `localPlayer(scene)`, never `scene.localUser` read alone: the app can
  hand the local user with no uid, only its `rsess_` session id, or with the placeholder id before the join, while the
  room's list holds the whole entry. `localPlayer` finds it there by session id, uid or `isLocal`, and is undefined
  until the app names the player; the world's `HostedRoom.me()` returns `localPlayer(scene)?.uid`.
- A page-hosted game holds against casual console cheats (the host checks every request and writes forged values back)
  but not against a cheater who is the host; a world where that matters hosts on a server
  ([share-state-and-sessions](../share-state-and-sessions/SKILL.md)).

## Players' requests

- Players' actions reach the host as one-shots carrying a tag of the page's own (one-shots reach every page in the room,
  never come back to their sender, and name the sender by session id: its uid is the user whose `id` matches `fromId`).
  The host applies its own actions directly, checks each request against what it serves now (a purchase must match an
  offer the item makes at this moment), and keeps its newest copy of anything it wrote until the write comes back, or two
  quick requests both buy the same step.
- Make every request name the state it wants ("tier 2", not "one more tier"), so a repeat is turned down as stale. Then a
  client can send again, to whoever hosts next, every press made since a little before the old host was last heard from,
  and queue presses made while no one hosts, so nothing is lost in a handover and nothing is bought twice.
- Test the real message serializer in both directions. Compare the action and round IDs before sending and
  after reading. Record what the host accepted and how many effects each receiver saw. A local animation can
  play even when the message was refused. For late actions see [run-game-rounds](../run-game-rounds/SKILL.md).
- Ask for the role token until it comes: a space still loading refuses it, and a page that loads fast asks that early.
  Ask once per page load and hand that one answer to whatever needs it: a host serving its own presses never waits on
  the token (until it answers, the host counts as a non-owner, which only costs the owner a free action), or every
  press of a host without a token lands up to the lookup's minute late.

## A simulation every page runs

- Keep a simulation every page runs free of the SDK and the clock: pass the time into every call and draw randomness
  from a generator seeded alike on every page, so every copy steps alike and the Node tests and a balance sim run the
  same code the world plays.
- A body carried by velocity walks on until the page's next step brings its stop, and the simulation may hold it short
  of where it reached (behind a queue, at a blocker's face). On a stop, slide it from where its last leg has carried it
  onto the simulation's spot over a fraction of a second; halted where it stands it sits inside the blocker, then jumps
  back on its next move.
- State a page writes back in batches from a running simulation (wear on a barricade, shared every half second) carries
  what it was measured against (the barricade's build, which a repair changes) and is dropped once the stored state has
  moved on. Otherwise a write queued just before a player's action lands after it and undoes it, while the action's
  side effects (a cooldown, the gold spent) stand.
- A simulation every player watches (a wave of enemies) runs on every page, but only the host's copy decides: it sends
  its whole state (position, pace, health, effects, what died, the score) as one packed one-shot about twice a second,
  and each other copy brings itself into line with it. Don't share it as a stream of separate events (deaths, pace
  changes) in space state: each kind ends up with its own ordering race and a joiner has to replay them all. Reconcile
  gently: shift the whole copy's clock when it drifts past a few tenths of a second, close a small gap in position by
  walking faster or slower for a second, snap only a large one, and leave stops (an enemy held at an obstacle) to the
  copy's own rules while it's still short of where the host has it, or it jumps. Keep the ids of what died, so a joiner
  never spawns them, and give a page that takes over hosting nothing to rebuild: its copy already holds the state. Test
  it in Node by running two copies side by side, one with its clock seconds off, and asserting nothing jumps.
  Correcting rather than interpolating between snapshots is what a low send rate needs: interpolation holds each copy
  several snapshot intervals behind the host ([snapshot interpolation](https://gafferongames.com/post/snapshot_interpolation)), well over a second at two a second,
  where a copy running the same simulation is only as far off as its last correction.
- The app drops any one-shot over its size limit ([scene events](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md)) without an error, so an oversized snapshot just leaves every other copy
  unfollowed. Send only what another copy can't work out itself (entries for what's still standing, not every one made
  this round; ids from a counter that travels with it), split a snapshot still too big into parts that each carry some
  units, and merge parts by id rather than replacing lists. A test runs the biggest wave at the largest crowd and
  asserts every message fits and a copy fed only those messages ends up matching the host.
- Two copies of a simulation stepping a moment apart agree on where a walker is, but not always on which of several
  bodies reaching a queue together takes which place; the host's next snapshot settles it. Bound a sync test's
  correction to a step's walk for walkers and one queue place more for held bodies, and draw the correction as a slide.
- Place anything that holds attackers (a barricade, a gate) by where they crowd, not by its own middle: measure from
  every spot meant to cover it to the face the attackers stop at, against the shortest reach that should cover it, and
  set it where those distances match. Midway between two defenders' road points left the face a metre out of reach of one.

## Resets

- A reset races every phase change already in flight: a wave's end that pays, closes the shop and then writes the next
  phase lands its write on top of the fresh game. Count resets in the run, have each phase change read the count as it
  starts and give up after any await that a reset has passed, and stop the running simulation at the press.
