# Secrets the server deals

Hidden hands or roles nobody but their holder may see, the table's host included, come from the score server: the
page uses `serverDeals(scene, { url })`. Each seated page publishes its `account()` (in its seat request or its user
state); the table's host calls `start(game, roster)`, one roster entry a seat (that seat's account, or null), and puts
the `dealId` it gets in the table's record. `items(game, dealId, seat, count?)` deals this player's seat from the pile
the server shuffled for that deal, only to the account the roster names, and answers the same on every ask, more as
`count` grows; `show(game, dealId)` shows the player's seat at the end, and `shown(game, dealId)` reads every shown
seat from the server, so no page can fake another's. The world lists its piles in the template's `src/deals.ts`,
each with `mostDraw`, the most one ask adds past the hand. The limits:

- The server caps how many items an ask draws and a seat holds; which turn may draw is the game's, so the table's
  rules decide when a seat asks.
- The roster is only as honest as what the pages publish and the host sends. A page publishing another account's id
  only leaves its own seat undealt; a host naming its own second account in a player's seat has that player refused
  with `not-your-seat`, so a page refused its own seat says the deal isn't fair rather than playing it.
- The rules that read the hands (who won) still run where the world puts them; on a page, a modified page can lie
  about them, so show every hand at the end and let each page judge from what the server shows.
- Whoever runs the server can read every deal. A game where the dealing player may know every hand can seal them
  without a server ([build-a-board-game](../build-a-board-game/SKILL.md), Seats, turns and tables).
