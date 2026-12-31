# Scores and saves players can't fake

Contents: [Setting it up](#setting-it-up), [Saves the server checks](#saves-the-server-checks), [Progress while a player is away](#progress-while-a-player-is-away), [Security on every host](#security-on-every-host).

## Setting it up

A board or a save the page writes itself (space state, a world file) holds whatever a modified page sends. Where a
score or progress matters to other players, the page proves who its player is and a server of the world's own works
the results out:

- The page uses the kit's `scoreServer` (`altspacevr-kit/features`): each request fetches a nonce from the server,
  asks the app for a role token carrying it and sends the token; `submitRun` with a run id made once per run
  (`newRunId`, or `startRun` for a replayed game, which also hands the page the server's seed to play),
  `readBoard` with the player's own place, `loadSave` and a debounced `save` that tells the player when a save didn't
  keep and sends it again by itself, unless the server turned its data down. Saves close together
  go up as one within ten seconds, and leaving sends nothing, so call `flushSaves()` right after what a player must not
  lose (a purchase, a finished level), and otherwise save every few minutes: each save costs the host requests and
  writes, and a free plan's day runs out for everyone at once. In SDK Play mode it logs once that there is no token and
  the game plays on
  ([World Roles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md) says why).
- The server is the kit's `template/score-server/`, copied from the kit's repository at the pinned tag into the world's
  repo. The world lists its games in `src/games.ts`: bounds per game (most per run, runs a minute, gain a day) and, for
  a deterministic game, a `replay(seed, inputs)` run against the seed the server issued, whose score wins over the
  page's. Its README has the endpoints and the deploy steps.
- Any of three hosts runs it, with the same endpoints and checks: Cloudflare (a Worker with one Durable Object per
  world), Bonto (the Node host as an app; a sleeping app wakes on its next request) or a VPS or machine of the
  creator's own (the README's "Run it on any host").
- A run's inputs prove the score they make, not that a person played them, so a replayed game keeps its bounds too.
- Board names are whatever players call themselves: the server strips control and bidi characters, and the page shows
  them as plain text, never as HTML or rich text.

## Saves the server checks

Saves the server checks, when a world wants it: the page checks what it can, the server decides.

- A slot the world doesn't list keeps whatever the page sends, as before. To have the server judge a slot, list it in
  the server's `src/world/saves.ts` with a `check`, written by the world or combined from `saveRules.ts`:
  `onlyGrows` (a value that may never fall), `numberWithin`, `mostBytes`, and `boundedGain`
  (below). The server refuses an implausible save with the world's reason and keeps the one it had; the page tells the
  player and goes on from it.
- `src/world/` imports only itself and pure `altspacevr-kit/math` helpers (no BS); `npm run check:world` requires byte-identical page/server copies and matching kit release tags in their `package.json` files.
- `loadSave` answers `savedAt` (when the slot was last kept, null for a new player) and `now`, both from the server's
  clock, for any rule that needs to know how much time passed; never take that from the device, which a player can
  wind forward.
- A rule or balance change reaches players a page at a time: someone with the old page still open, or a device copy
  made under the old rules, sends saves the new check refuses, and they lose progress. For a transition period the
  slot's check accepts a save valid under either the current rules or the previous build's, and still refuses
  anything beyond both; keep the previous rules beside the new ones until the old pages are gone, with a test for each.
- Save and reopen the same test slot after a valid early route with its prerequisites met but no awards yet,
  then after a late milestone. Repeat across the version change. Check the actual route and inventory on
  reopen, not just the save response. Send an invalid update too and verify the original still opens unchanged.
- Load before saving. A load can fail while the space is still loading, and a page that plays on from a blank start
  would save it over the player's progress, so a slot whose load was asked for and hasn't answered takes no saves.
  Ask again after a few seconds, then less often, until it does, and only then let the player's progress count.
- Give `scoreServer` a `latestSave(slot)` that returns the current state, so a failed save goes again by itself with
  fresh data. Never resend an old copy: it arrives dated now, and a checked slot then refuses the saves after it.
- One account open on two devices (a headset left on, a second tab): the server keeps the newer save and refuses one
  from a page whose progress grew from an older save (`save-behind`). It works by itself for every slot the page loads
  before saving. The page then saves nothing more of that slot until `loadSave` answers, and tells the player to rejoin.
  To handle it in the world, pass `onSaveBehind(slot)`: say that newer progress exists, and load it when the player
  presses a button. Loading by itself on every refusal lets two devices in play keep undoing each other.
- A device copy backs the server up: the page keeps the save in device storage every few seconds, and on rejoin, if
  that copy is newer than the server's, sends it through the same server checks before it counts. It only helps on the
  same device. Compare the copy with the server's save after reading both with the current build's reader, never as
  stored text: a copy an earlier build wrote never matches a save that has gained fields since, and its unsent play is
  dropped without a word. Write it at every purchase too, and keep in it the save it grew from and any save still on
  its way: after a quick rejoin the server may hold either, and a copy that knows only the first is thrown away.

Choosing how a board ranks: pick what fits the world, there is no one shape.

| Option | How it works | Pick it when |
| --- | --- | --- |
| Runs the server replays | The page submits a run, the server replays it from its seed (`submitRun`, `readBoard`). | A game round is deterministic from a seed and inputs. |
| Scores from active play | A board's function reads only what the player did while present from their latest kept save. | Progress happens only while playing and the save carries it. |
| Scores from saves | A slot's `boards` in `src/world/saves.ts` score each player's latest kept save with the world's own function; no page-sent number reaches it. | There is no run to replay, and the save is the record. |
| Scores from saves, projected | As above, with `projected` adding the rate times time away, to the world's cap, when the list is rebuilt. | Progress keeps growing while a player is away and the board should show it. |

Save boards in any form: reading one (`readSaveBoard`) takes no token and costs no write. The server rebuilds the top
list from every save at most every five minutes and answers from memory between, with `refreshedAt`. A player's own
rank and score come back with each save (`onSaved`), so the page never reads the board for itself.
Each board says exactly what it counts (for example, the base rate without temporary boosts), the player's own stats
show that same number, and every view of a board (the top and the places around the player) comes from one snapshot,
with its time shown, so the views never disagree.

## Progress while a player is away

If progress grows while a player is away (optional):

- Nothing runs while the player is gone: no background worker ticks their progress. When they return, the page works
  out what they earned from `now - savedAt`, capped by the world, and saves straight away, so the same absence isn't
  paid twice.
- The slot's `boundedGain` check refuses a save that gains faster than the world's rate times the server time since the
  last save (capped). The server dates a save when it arrives, so a slow one leaves the next with more play than time;
  the rule carries unused time over, up to a minute, so honest saves fit and repeated ones gain nothing.
- A rule of the world's own that compares play with time needs the same care: keep unused time in the `spare` its check
  is handed, and give a boost that ends between two page ticks a few seconds' grace. Where the page checks a save itself
  and finds it early, it sends a later save with fresher play. Holding the same save back makes the next one look
  earlier still, and the wait grows for the whole visit.

```ts
const MOST_AWAY_MS = 8 * 60 * 60 * 1000;
const LOAD_AGAIN_MS = 5_000;
const MOST_LOAD_AGAIN_MS = 60_000;
async function join(waitMs = LOAD_AGAIN_MS): Promise<void> {
  const loaded = await scores.loadSave("progress");
  if (!loaded.ok) {
    if (loaded.reason !== "play-mode") setTimeout(() => void join(Math.min(2 * waitMs, MOST_LOAD_AGAIN_MS)), waitMs);
    return;
  }
  const { data, savedAt, now } = loaded.value;
  const awayMs = savedAt === null ? 0 : Math.min(now - savedAt, MOST_AWAY_MS);
  progress.restore(data);
  progress.grow(awayMs);
  scores.save("progress", progress.state());
}
await join();
```

## Security on every host

Security on every host, the Worker included:

- HTTPS only, and CORS locked to the world's own address.
- Verify the role token on the server, as
  [World Roles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md) says, and take
  the player only from it; a role or a player the page names proves nothing.
- The server decides how much a board shows: a page showing a top 10 doesn't stop a caller asking for more, so set
  `shown` per game (`src/games.ts`) or per save board (the slot's `shown` in `src/world/saves.ts`). Rows carry a
  name and a score, never an account id.
- Per-player data (a rank, a save, a balance, a place on a list, a seat's items) comes only from the token's player;
  no route takes an account id to read someone else's.
- Admin routes (`/access/admin`, `/backup/*`) need the host's secret in an `Authorization` header, sent from a server, never a page.
- Errors say what to fix and nothing more: no token, secret, account id or internal detail in an answer or a log.
- Limit how fast each player and each address is served: the template limits every token request per player, runs per
  player per game, and requests per address on both hosts (a Workers rate-limiting binding, or a token bucket on Node).
- Secrets (the template's `NONCE_SECRET`, signing keys, API keys) live in the host's environment, never in the page or
  the repo.
- Validate and size-cap every input, and count each run id once, so a retry never counts twice.
- Log no tokens or personal data. Before every server update, follow the README's Update a server that has saves: the
  order of server and page, and what must never change.
- Set up backups before players have much to lose (README, Backups and restores): a copy before every deploy, one
  player's saves or everyone's put back, and a check of the copy against new rules. The secret and the copies stay on the
  creator's computer, never in the repo or in a chat. Ask the creator before any restore with `--apply`.
- One server per world: on Cloudflare a second world deployed under the same Worker `name` takes over the first one's
  server and saves.
