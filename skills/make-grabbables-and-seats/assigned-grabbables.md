# Grabbables assigned to one player

Native Synced Object already arbitrates a held object and resets idle scene props; use it for an ordinary shared
pickup rather than adding a second lock ([multiplayer](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md#synced-objects)).
`wireAssignedGrabbable(scene, { graph, assignedTo, me })` (features) adds only the world's assignment decision.
The authoritative game record supplies one uid or null; use its session/revision to reject a departed player's record.
Call `refresh()` whenever assignment or local identity changes, and `respawn()` on the assigned player's page.
It rechecks assignment before dispatch. Dispose revokes the local grant. Assignment is not transferred by grabbing.

*Needs an app test:* one shared graph on the scene-built body, with per-instance grip colliders and home marker:

1. The body has native Synced Object, World Object, Rigidbody and grab handles. Disable collision/proximity ownership;
   use kinematicIfNotOwned. Graph Allowed starts false. Keep grip colliders off Grabbable until allowed; preserve any
   separate solid collider needed for world physics. Native ownership handles simultaneous legitimate grabs.
2. On BS Callback `<graph>:allowed`, read the boolean JSON text and set Allowed. Put grip colliders on their authored
   grab layer only while true. False runs native Release Grab before changing the colliders; it never freezes a hand.
3. On Grab, if Allowed is false, Release Grab immediately. Otherwise Take Ownership and make the held body dynamic;
   hand joints and motion stay native. On Release, use the world's resting-body policy. Check Do I Own before any
   home or velocity writes, and never write velocities on a kinematic body.
4. On BS Callback `<graph>:home` with true, recheck Allowed, Release Grab, Take Ownership, then wait for Do I Own
   on subsequent frames with a world-supplied timeout. On success, clear dynamic-body velocities, move to the home
   marker and apply the resting-body policy. On timeout, report the failure to the page; do not move a remote copy.
   Revocation clears pending home work. Return IDs use the same graph name the page supplied.
5. Test another player grabbing, assignment changing while held or while ownership is pending, both hands,
   distance grab, release, respawn and a late join. A page grant is an honest-client rule; valuable game actions
   still go through their host/server permission checks.

The native nodes and events are in [Visual Scripting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md),
and [graph messages](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md) owns the callback format.
