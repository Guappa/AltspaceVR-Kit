---
name: build-a-board-game
description: "Use when adding a table or arcade game: a board game such as chess (pieces, rules, turns, shared state), seated players taking turns with a deadline at several tables, each hosted by its own players, hidden hands dealt by a server or sealed by the table's host, or machines players claim and play while everyone watches (deterministic sessions, 2D circle physics, a drop-and-merge template, runs a score server replays). Asked as: a chess or card table, an arcade machine, a match others watch."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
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
built from the kit's page package; the kit's `docs/page-package.md`, Arcade machines, has the code. A thin cabinet whose
front should look metres deep is in [show-the-outdoors-through-windows](../show-the-outdoors-through-windows/SKILL.md), A deep
box behind a flat panel:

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
  kit's `watchLocalPresence`). One machine a player; the records are keys the host owns.
- **Draw on the page texture**: the template's canvas sits in a page-screen region and takes presses through
  `wireScreenClicks`, whose `across` is the aim ([write-the-page-script](../write-the-page-script/page-screens.md), page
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

## Seats, turns and tables

A table game where seated players take turns (a dice race, a word game, a card game) stands on `wireTables` in
`altspacevr-kit/features`, one table or several, in any world. Where players should be matched and each match gets a room
of its own, set the world up on altvr.app as a matchmade game: the app's
[Matches](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/matches.md) then give the roster and the
host, but no turns, and nothing in an open world or in Play mode. The kit's `docs/page-package.md`, Seats, turns and tables, has the code. The world gives
the game as a `TableGame`: `fresh`, `readState`, `readAction`, a pure `act` that says whether the turn ends, and
`timeUp`, what the table does for a player out of time. The rules stay the world's own.

- **Seats are the SDK's Seat component**, set up as
  [make-grabbables-and-seats](../make-grabbables-and-seats/SKILL.md) says. The component raises no events of its own
  ([player-setup](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)), so the page
  tells the tables: `sit(table, seat)` from the seat's click (or the world's own join button, which calls the seat's
  `Sit()`), `stand(table)` when the player gets up. The host keeps who sits where, frees the seat of a player who stands
  or leaves the world, and shows every page the same seats, a late joiner included.
- **Whether a player is close enough to sit is the world's check**: the host seats whoever asks for a free seat, so
  offer `sit` only from the seat's own click or a zone round the table.
- **Turns go through the table's host.** A press is a request naming the move it follows; the host serves it only from
  the seated player whose turn it is, so a modified page can't play someone else's turn or play twice. The table's
  record is a key its host owns. Turns run in seat order once `minPlayers` sit, each with `turnSeconds`; a deadline
  that passes runs the game's `timeUp` and passes the turn on, a player who leaves on their turn gets the same, and one
  who lets `freeAfterMissedTurns` turns in a row run out is stood up so the table plays on.
- **Each table has its own host**, elected from its seated players, or with nobody seated the players near it (the
  world passes `near`, a zone round the table read with the kit's `watchLocalPresence`). A table nobody is at stays with the room's
  line of hosts. One page never hosts every busy table, and a host that stalls is taken over from by the next player
  at that table alone, who carries the turn and its clock on; the other tables never notice.
- **Hidden hands, two honest ways.** Everything a table keeps is in space state, which every page reads, and a page
  can't send one player anything the others can't hear. With no server, whoever deals sees every hand.
  - Where nobody may see a hand but its holder, the table's host included, the world's score server deals them: the
    host starts each deal with the seated players' accounts and puts the deal id in the table's state
    ([share-state-and-sessions](../share-state-and-sessions/dealt-secrets.md), Secrets the server deals).
  - Where the dealer may know every hand but nobody else may (a dealer who doesn't play, or a game where it doesn't
    matter), the host seals them. Each page keeps a key pair on its device (`sealKeys`) and publishes the public half
    in its own user state (`publishSealKey`), which only its player can write
    ([multiplayer overview](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)). The host
    shuffles with `shuffled(pile)` (`fairRandomInt` by default), commits to each seat's items and seals them to that seat's key
    (`dealSealed`), and puts the sealed seats in the table's state with `hostChange`, since sealing awaits and `act`
    can't. Each player opens their own (`openSeat`, checked against the seat's commitment, so a dealer can't seal one
    hand and commit another). At the end each player shows their opening by any route (an action, a request), and every
    page runs `checkShowdown` over the commitments, the pile and each other, so a forged, repeated or invented item
    breaks that seat.
  - A new host never saw a sealed pile, so it can't deal more from it: end the round rather than deal again from a
    guess. Openings the players hold still settle the showdown without the old host.
- **Stakes on a table** settle on the score server, never by a page's word: the host starts each round there and puts
  its id and closing time in the table's state ([share-state-and-sessions](../share-state-and-sessions/play-credits.md), Play
  credits).
- **Test the game pure first**: play it through `tableTurns` in Node (seats, turn order, a time-up, a refusal), then
  test in a room of several players ([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)) with a host
  that stalls, one who leaves mid-turn and a late joiner.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [javascript-api/user-multiplayer.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/user-multiplayer.md)
- [javascript-api/scene-events.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md)
- [components/player-setup.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
