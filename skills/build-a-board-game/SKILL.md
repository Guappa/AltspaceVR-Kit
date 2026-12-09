---
name: build-a-board-game
description: "Use when adding a table game such as chess: pieces, rules, turns and shared state."
metadata:
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Build a board game

## Games (chess)

chess.js (BSD-2-Clause, notice kept) checks moves; the whole game is one space-state key. A dropped piece snaps to its
square's centre at the board's height when legal and its colour's turn, and back otherwise. Captured pieces line up beside
the board; castling moves the rook, en passant takes the passed pawn, promotion swaps in a spare queen kept switched off
until then. A desk bell resets the board for a seated player; give it a shape people recognise. A board model is square, so
it fits either way round: check each player has a light square at their right (h1 and a8) by sampling a top-down render, and
turn the board, not the pieces.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [javascript-api/user-multiplayer.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/user-multiplayer.md)
- [javascript-api/scene-events.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md)
