# Owner-only and room-admin tools

A private instance's creator is that room's admin (`isAdmin`, `isSpaceAdmin`) but not the world's owner
([Private Instances](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/private-instances.md),
Which room am I in?). A panel shown on `isSpaceAdmin` therefore appears for any player who creates a private instance.
Decide per tool whose it is:

- **The world's owner** (`who: "owner"`, from `world.isOwner`): the world's settings, a reset of what every visitor
  shares, anything a party's creator must never reach. The owner sees it in every instance.
- **The room's admins** (`who: "roomAdmins"`, from `isAdmin`): running this room's round, a start or kick button,
  whatever a party's creator may do in their own room. The owner and moderators count everywhere, a creator only inside
  their instance.
- **Players the owner grants** (`who: "granted"`): a light desk, a DJ booth, a stage's controls the owner hands to
  helpers. The owner sees it too. `wireGrants(store, path, visibility)` passes the granted uids to
  `visibility.setGranted(uids)`, the list already there and every change, read from a protected key ([SKILL.md](SKILL.md)), so a
  player can't grant themselves; nobody but the owner sees it before that list arrives.
- **A server-checked role** ([World Roles](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/world-roles.md)):
  whatever must hold against a modified app (a save, a licence, credits). Showing the tool is still the page's job.

The page wires one list with `wireVisibility` (`altspacevr-kit/features`), each object with who sees it and where:

```ts
const visibility = await wireVisibility(scene, [
  { name: "ownerPanel", object: "Admin/OwnerPanel", who: "owner" },
  { name: "startRound", object: startRoundButton, who: "roomAdmins", where: "private" },
]);
```

A private instance's creator then sees the start button in their room and never the owner's panel; the owner sees
both in a private instance and the panel in the public one. Every object is hidden as soon as the page wires it and
stays hidden until the app names the room (and, for a granted rule, until the grants arrive), so nothing shows to the
wrong player in between; the list is read again on each join and reconnect.

- **Play mode:** there is no room there, so every rule stays hidden. Pass `{ playMode: "shown" }` to see them while
  testing in the editor; an app too old for room info answers like Play mode, so drop it before publishing.
- **Admin objects start active.** One saved inactive never reaches the page, by path or directly, so it can't be
  shown; expect a brief flash before it's hidden.
- **Showing is not permission.** A modified app can show itself any object. The host carries out an owner's request
  only when its one-shot's `fromAdmin` holds (it is the owner's alone), and the world's server only with a verified
  role token. A private instance's creator has no such proof, so a room-admin tool only does what the room would let
  any player there do.
