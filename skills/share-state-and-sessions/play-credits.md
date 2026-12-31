# Play credits

Credits a page keeps (its own storage, space state, a self-reported board) are whatever a modified page writes, and a
device reset hands out a fresh balance. A world with stakes and payouts (a wheel, a toss, a table's pot) keeps every
balance on its score server instead:

- The page uses `creditLedger(scene, { url })` (`altspacevr-kit/features`): `balance()` (the balance, top-ups left or
  `"off"`, and every game's odds), `topUp()`, `round(game)`, `stake({ game, roundId, pick, amount })` and
  `settle(game, roundId)`. Rounds are the server's: the table's host calls `round` and puts the `roundId` and
  `closesAt` in its record; the round takes stakes until `closesAt` (the game's `stakeSeconds`) and settles only after
  it, so no staker closes a round early and nobody stakes on a round the server never issued. Each player settles
  their own stake once the window ends. The server takes a stake and pays a settle once per player and round, so a page
  resends either after a fault and nothing moves twice, a restart included. A round's outcome is drawn once, on the
  first settle after the window, the same for every player in it.
- A stake nobody settles within 30 days of its round closing is dropped with its credits, so a page settles every
  stake it made, on its next visit if it left mid-round. A stake on a pick or outcome the world later takes out of the
  game is refunded whole.
- The world lists its games in the template's `src/ledger.ts`, each a stake window and an outcome table (a weight, and
  what a stake on it pays), which the server draws from with the platform's own random source, so the odds a page shows
  are the odds played. The server stops on rules that break its checks and names the one.
- An outcome a page decides can't be settled honestly: a payout the page reports is whatever a modified page says. Put
  the outcome on the server, as an outcome table or a replayed game, or keep credits out of that game.

Responsible design, which the template keeps in code where it can:

- **Play credits only.** The ledger has no route that buys, sells, sends or cashes out credits (`LEDGER_ROUTES`, which
  a kit test pins), and none takes a balance from the page. A world built on it adds no purchase, real money,
  cryptocurrency or wallet, and gives nothing of value for credits.
- **Odds shown.** Every game's chance and average return come with the balance and with each stake; show them beside
  the stake, in the player's language ([write-the-page-script](../write-the-page-script/SKILL.md), Words in the
  player's language).
- **Top-ups capped.** One is there only below the world's floor, counting credits on unsettled stakes, and only so many
  in any 24 hours; every balance has a ceiling, so nobody hoards a fortune to show off.
- **No pressure by default.** No near-miss teasing, no big-win announcements to the whole world, no board ranked by
  balance (rank wins or skill if anything), and an age and content note on a plaque where the theme is chance, never a
  pop-up that forces itself on a player.
- The SDK docs link no platform policy on games of chance; read SideQuest's own terms before publishing one.
