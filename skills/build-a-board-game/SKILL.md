---
name: build-a-board-game
description: "Use when adding a table or arcade game: a board game such as chess (pieces, rules, turns, shared state), or machines players claim and play while everyone watches (deterministic sessions, 2D circle physics, a drop-and-merge template, runs a score server replays)."
metadata:
  category: "interaction"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Build a table or arcade game

## Games (chess)

chess.js (BSD-2-Clause, notice kept) checks moves; the whole game is one space-state key. The pieces are grabbables but
not synced objects: the key holds where each one stands, and every player's page places the pieces from it, so a
board's thirty-odd pieces add nothing to the synced objects the room's first player sends
([make-grabbables-and-seats](../make-grabbables-and-seats/SKILL.md)). A dropped piece snaps to its
square's centre at the board's height when legal and its colour's turn, and back otherwise. Captured pieces line up beside
the board; castling moves the rook, en passant takes the passed pawn, promotion swaps in a spare queen kept switched off
until then. A desk bell resets the board for a seated player; give it a shape people recognise. A board model is square, so
it fits either way round: check each player has a light square at their right (h1 and a8) by sampling a top-down render, and
turn the board, not the pieces.

## Arcade machines

A machine one player plays and the room watches (a drop-and-merge game, a falling-block puzzle, a pinball table) is
built from the kit's page package; the kit's `docs/page-package.md`, Arcade machines, has the code:

- **The game is pure and deterministic**, the world's `DeterministicGame`: `newGame(seed)`, a fixed-tick `step`,
  `accepts`, `applyInput`, `save`/`load` as plain JSON, `hash`, `tick`, `readInput`, `over`, `score` and a `mostTicks`
  cap where the page ends a run and the score server's replay stops. The same seed and inputs
  must give the same state on every engine, so the step uses integer or fixed-point maths (or float operations in one
  fixed order), no clock, no `Math.random` (a seeded random kept in the state), no trigonometry, `pow` or `exp`, and
  walks its pieces in a fixed order (by id, never by arrival). Drawing may use anything. A world's test plays one seed
  and input list twice over thousands of ticks and compares hashes, and sends a save through JSON mid-run and plays on.
- **Bodies that roll and stack use the kit's circle physics** (`stepWorld` in `altspacevr-kit/math`): circles in a box
  open at the top, gravity, restitution, friction, sleep and a merge hook for touching pairs, all in whole fine units,
  so it is deterministic too. Don't build a 2D game on scene rigidbodies through the bridge: every call lands frames
  later, the result differs per device, and nobody else can replay it.
- **Every page runs the session** (`wireSessions`, or through stations): the player's page plays live and sends each
  input numbered with its tick and a beat with its hash; every other page replays a little behind, rolls back to a
  checkpoint for an input that arrives late, asks for inputs it lost, and loads a snapshot in parts when it joins
  late or its hash differs. Keep inputs small (a number, a short list): the app drops a one-shot over its size limit
  ([scene events](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md)).
- **Stations** (`wireStations` in `altspacevr-kit/features`) put the session on machines: a player claims one through
  the host, plays, leaves or plays again, and the host frees it after the game over, when the player leaves the world,
  goes silent, or stands away from it for a while (the world passes `near`, a zone round the machine read with the
  kit's `presence`). One machine a player; the records are keys the host owns.
- **Draw on the page texture**: the template's canvas sits in a page-screen region and takes presses through
  `wireScreenClicks`, whose `across` is the aim ([write-the-page-script](../write-the-page-script/SKILL.md), page
  screens). The page moves no scene object per frame.
- **Scores players can't fake**: with `scores: { server, game }` a claim starts the run on the world's score server,
  plays its seed, and the game over submits the inputs; the server replays them with the kit's code copied into its
  `src/kit/` and its score wins ([share-state-and-sessions](../share-state-and-sessions/SKILL.md)). Copy `src/kit/`
  from the same kit tag the page pins, and cap a replay's ticks, since it runs on the server's CPU.
- **Cost**: every page simulates every busy machine. Measure a full room of busy machines on Quest
  ([measure-performance](../measure-performance/SKILL.md)) before adding machines.

The drop-and-merge template (`dropAndMergeGame`) takes the world's sizes (a radius and a score each), the container and
the line: a piece drops where the player aims, two touching pieces of one size merge into the next and score it, two
of the largest vanish for its score, and a landed piece above the line for the world's time ends the game.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [javascript-api/user-multiplayer.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/user-multiplayer.md)
- [javascript-api/scene-events.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md)
