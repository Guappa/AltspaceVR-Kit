# Access for some players

A VIP area, supporters-only content or a perk paying members get: the score server decides who is on which list, and
the page only acts on its answer. End to end:

1. The page asks the server for a nonce, the app signs a role token carrying it (`GetRoleToken(nonce)`), and the page
   sends the token; `scoreServer`'s `hasAccess(list)` and `accessLists()` do all three.
2. The server verifies the token (signature, issuer, the world's id as audience, expiry, its own single-use nonce) and
   takes the player from the token's `sub` alone, then looks them up on the world's lists in the template's
   `src/world/access.ts`.
3. The lists are filled from outside the page: account ids in the file itself (they sit in the repo), roles the file
   admits, and accounts an admin or a membership platform's webhook adds and removes through `/access/admin` with the
   host's `ACCESS_ADMIN_SECRET`. A player learns their own account id from `/account` (a panel showing it, to paste
   into the platform's form); one who pastes someone else's only gifts that account the perk.
4. The page acts on the answer: shows the door, the menu or the grab, or leaves them hidden.

What a list entry can say, and when to use each:

| Clause | How | Use it when |
| --- | --- | --- |
| Named in the source | `accounts` on the list in `src/world/access.ts` | A handful of people for good (the team, testers); removing one is an edit and a deploy. |
| Admitted by role | `roles: ["owner", "moderator"]` on the list | The world's owner and moderators should get in without anyone listing them. |
| Added by an admin or a webhook | `/access/admin` with `action: "add"` or `"remove"` | Membership changes without a deploy. |
| Lapses on a date | `until` (ms since the epoch) on an add, checked against the server's clock | A paid month, a trial, a pass for one event; a renewal sends a new `until`. |
| Sent twice, applied once | `eventId` on the change | A platform's webhook, which retries deliveries; a retried old add never undoes a later remove. |
| Every list in one ask | `accessLists()` (`/access` with no list) | The page gates several things; one request answers them all. |

Membership of a SideQuest group alone needs no server: the SDK's Verify Group component, or its node in a graph,
checks it ([VerifyGroup](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md#verifygroup)). The lists here are for grants the world's server
holds.

Gating in the page, with the kit's own pieces: `wireVisibility` takes `who: { access: "<list>" }`, and
`wireAccess(scene, scores, visibility)` passes the server's answer to it once now, when the local player joins and
every five minutes (`refresh()` asks again at once, say after the player has just joined the platform). A timed place
closes at its `until` by the server's clock even while the server is out of reach; one without an `until` stays until
an answer drops it. The same rule
shows an object or a menu, opens a door, or makes a grab work only for members: grabbing works on colliders on the
Grabbable layer ([VR interaction](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)),
so the rule moves the grip's collider onto it, and `ReleaseGrab` on `grab` lets go of anything a non-member still
reached ([GameObject API](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/gameobject-api.md)).

```ts
import { scoreServer, wireAccess, wireVisibility } from "altspacevr-kit/features";

const scores = scoreServer(scene, { url: SCORES_URL, tell });
const barrier = await scene.FindByPath("Lounge/VipBarrier");
const grip = await scene.FindByPath("Lounge/Trophy/Grip");
const visibility = await wireVisibility(scene, [
  { name: "vipMenu", object: "Lounge/VipMenu", who: { access: "vip" } },
  { name: "vipBarrier", apply: (allowed) => barrier?.SetActive(!allowed), who: { access: "vip" } },
  { name: "vipTrophy", apply: (allowed) => grip?.SetLayer(allowed ? BS.L.Grabbable : BS.L.Default), who: { access: "vip" } },
]);
const access = wireAccess(scene, scores, visibility);
```

What holds and what doesn't:

- The gate in the page is a convenience on each player's own client: a modified page can show itself anything, open
  any door and grab anything. Only what the server holds is enforced: saves, rewards, unlocks, credits, anything another
  player sees. Anything valuable behind the gate goes through the server, which checks the list itself before it
  answers (a save slot, a reward, a download), so a hidden door is never the protection.
- An account id or a name the page sends proves nothing; the server reads the player only from the verified token, and
  answers only for that player.
- A role token proves which account the request comes for, not that a person pressed anything: a script holding the
  player's app can ask too. Bounds and rate limits still apply to whatever the list unlocks.
- `ACCESS_ADMIN_SECRET` lives in the host's secrets and is sent only server to server (`Authorization: Bearer`); never
  put it in the page. A platform that signs its webhooks its own way gets a small adapter in front that verifies the
  platform's signature before calling `/access/admin`; the template's README shows the shape.
