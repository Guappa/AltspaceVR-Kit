# Controls on the player and the radial menu

## The radial menu and what sits beyond it

- The radial menu holds two world buttons (`BS.WorldOption`, slots 1 and 2), and one a page script makes shows the
  default world icon; only one placed in the scene in Unity takes a custom icon, in its Icon field
  ([World Option](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md)): a transparent PNG, a light glyph for the radial's dark circle, its press
  sent to the page's code by a graph's **On World Option** into **Send Page Message**, for the presser only. For more, attach a launcher:
  FireRat's Fire-V-Player puts a grid button on the left wrist that unfolds its volume, skip and play buttons (its `HAND_PLACES` in https://vidya.firer.at/core.js shows the placements and offsets; many worlds use it).
- Attach with the `AttachedObject` component: `avatarAttachmentPoint` a hand bone or `HEAD`, the offsets, then
  `Attach("me")`: an attachment always goes on the local player, and `scene.localUser.uid` can be missing.
  `LegacyAttachObject` still works (SDK `Docs/reference/legacy-apis.md`), but the component is the documented path.
  With `autoSync` off only the local player sees it, so each player builds their own and owner-only buttons exist on
  the owner's page alone.
- Once an object is attached to a player, the page can no longer change it: the app answers `DENIED: target does not
  belong to this world`. A small graph on the object applies its look and state, and the page only sends it the data
  (graphs for the scene, the page decides). An attachment switched off and on, or reset, comes back in its default
  look, so the page keeps the wanted state and sends it again every few seconds; never assume a send stuck.
- A wrist in VR; a desktop player can't turn a wrist to look at it, so pin it to a corner of the view on the head
  (Fire-V-Player's corner sits at about 0.6, -0.35, 0.5 at 0.075 scale). Offer Off and remember the choice per
  player (`savedChoices`, [shared-state.md](shared-state.md)), as the launcher ignores the Customize setting that hides world buttons.
- It can carry any number of actions: a shop reached from anywhere (weapon upgrades), game controls, media, the
  owner's tools. Every press is still a request the host checks as it would a board's. Keep one registry of actions
  that every front-end (boards, spot menus, radial, wrist) reads, with a rule per action for where it may be used
  (near its spot, between waves, anywhere): a remote build can take away the reason to walk the field.

## An owner's control

- An owner's control (a reset) is a `BS.WorldOption` button on the radial menu, shown by the page only to the player
  its tool is for: `isSpaceAdmin` also holds for a private instance's creator, so an owner-only tool reads the room
  instead ([share-state-and-sessions](../share-state-and-sessions/owner-tools.md), Owner-only and room-admin tools). Showing
  only decides what a page shows: the host carries out a press only from a player whose World Roles token verifies. A
  flag read from `scene.localUser` can arrive after the join, and a repeat `user-joined` updates the user in place
  without firing the event, so check it on an interval. A reset writes each feature's resting value through the
  state its watchers already follow, so every watcher must also handle a value that ends something running (a scare
  stops). In Play mode the player is no admin: set the local `UserData.isSpaceAdmin` and re-announce it with
  `link.OnUserJoined`, then press with `BSWorldOption.Press()`. A role-token check gets no token in SDK Play mode at
  all; test it with a throwaway build that takes the missing token as the owner's, never committed.
