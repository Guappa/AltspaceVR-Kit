# See where players give up

For a world whose creator wants to rebalance it: at which step players leave, and where they stay so long that it may bore
them. The world's own score server adds up anonymous totals ([SKILL.md](SKILL.md), Scores and saves players can't fake).
Nothing is counted until the creator lists steps, so offer it and let them choose. *Needs an app test:* it has run in the
kit's own tests, against the server on Node.

## What is kept

- One number for each step, and one for each step after 2, 10 and 30 minutes on it. That is all: no name, account, room, place in the
  world or time of the visit.
- The page sends its role token with a count, as with everything the server takes, so that only the app's players are
  counted. The server checks it and doesn't keep whose it was.
- The world's owner, its moderators and SideQuest staff aren't counted, as they play it unlike anyone else.
- With only a handful of visits the creator may still guess who a number was. Wait for more before reading anything
  into it, which the numbers need anyway.
- A line on the world's info board that says what is counted is a kindness to players.

## Set it up

1. List the steps in the server's `src/world/stops.ts`, copy the file unchanged to `page/src/world/stops.ts`, and deploy
   the server before publishing the page. `npm run check:world` holds the two together.

   ```ts
   import type { StopSteps } from "altspacevr-kit/math";

   export const STOPS: Readonly<Record<string, StopSteps>> = {
     main: { edition: "1", steps: ["arrived", "first-tool", "first-upgrade", "second-area", "finished"] },
   };
   ```

2. Tell the page how far its player is.

   ```ts
   import { wireStopCounts } from "altspacevr-kit/features";

   const stops = wireStopCounts(scene, { url, name: "main", ...STOPS.main });
   if (saved.stopPlace) stops.carryOnFrom(saved.stopPlace);
   stops.reached("arrived");
   progress.stopPlace = stops.furthest(); // kept in the player's save, now and after each step
   stops.reached("first-tool"); // as it happens; calling it again counts nothing
   ```

- **Steps** are moments nearly everyone passes in the same order, 5 to 15 of them. Reaching one counts the ones before it
  too, so leave out a step only some choose.
- **`carryOnFrom`** keeps a returning player from being counted again for what an earlier visit reached. Without saved
  progress leave it out: the numbers are then visits, not players.
- A player whose saved place is from another edition is counted once in the new one for every step they already passed. Save
  `furthest()` right after, or the next visit counts them again.
- The minutes run on the furthest step only, from the moment the player reached it in this visit.
- A count the server may already have taken isn't sent again, so a bad connection loses some. Compare shares, not single
  visits.

## Read it

`npm run stops` in the server's folder prints it, with the secret the backups use (the server's README, Backups and
restores):

```
main 1
  arrived: 200 reached it, 30 went no further (15%); 40 on it after 2 min, 3 on it after 10 min, 0 on it after 30 min
  first-tool: 170 reached it, 85 went no further (50%); 120 on it after 2 min, 60 on it after 10 min, 9 on it after 30 min
```

- **Many go no further and few stayed long:** they didn't see what to do, or didn't care to. Look at the signs and the
  first reward.
- **Many go no further after a long time on it:** it is too hard, too slow or dull there. Ease that step first.
- **Few give up but many stay long:** they like it, or it only just holds them. Watch someone play it.
- Players who are still in the world, or will come back, count as having gone no further until they reach the next step.

After a rebalance, or any change to the steps, change `edition` and publish both sides: the new numbers start from zero,
and the old ones stay beside them with their own steps. A page still open on the old edition is no longer counted.
Players from before the change bring the steps they had passed along, so what a change did to the early steps shows best once
most of the players are new.
