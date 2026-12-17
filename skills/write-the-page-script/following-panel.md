# A summonable panel that follows

Use `wireFollowingPanel(scene, { graph, allowed })` from `altspacevr-kit/features` after unity-loaded.
It starts dismissed. `summon()` places the panel level in front and begins following; `pin()` freezes its current
world pose; `dismiss()` hides it. `mode()` is the last command sent, not proof the graph acted.
The world supplies permission and input: bind its radial, keyboard or controller action to these methods, and
call `refreshPermission()` whenever its visibility/role state changes. Dispose dismisses and prevents new summons.
Every queued command rechecks permission before it is sent. Shared actions inside the panel still require host/server checks.

An Attached Object follows its bone exactly, and Billboard faces a viewer from a fixed spot. Neither provides
this summon/follow/dead-zone/pin behavior. Keep the composed movement in a native graph; the page sends only mode
changes, never poses. Read [attachments](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md#attachedobject),
[Get Local User State and graph nodes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
and [graph messages](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md).

*Needs an app test:* this is a graph method, not a prebuilt graph asset. Author one Script Graph asset shared by
every panel, with its Return ID and tuning in object variables. Run the SDK graph build validation before upload.
The native route uses standard allowed Transform, Vector3, Quaternion and Mathf members, with Get Local User State.

## Variables and scene

- An always-active controller holder, with Script Machine and its one Variables component.
- Panel: the transform of a scene-built board or quad carrying the page texture. Visible: its visual child,
  initially hidden by the graph. The graph holder stays active while the visual child is hidden.
- Mode: dismissed. Distance, HeightOffset, PositionDeadZone, AngleDeadZone, MaxSpeed, TurnSpeed and FollowRate:
  world-supplied positive comfort values, except HeightOffset which may be negative. Store InitialForward as the
  holder's horizontal forward, CurrentTarget and CurrentRotation. Keep the panel clear of the player's body.
- This method toggles a scene-built visual, not a page-created UIPanel whose tree disappears after SetActive.
  A UIPanel variant hides its UI root through the page, while the graph moves only its holder.

## Flow

1. On Start hides Visible and initializes Mode. On BS Callback for `<graph>:mode`, strip JSON quotes and accept
   only `dismissed`, `following` or `pinned`. An unknown mode does nothing. Dismissed hides Visible and stops motion.
2. Following samples Get Local User State on that native frame. Rotate Vector3.forward by the head rotation and
   project to the horizontal plane. If nearly vertical, retain InitialForward; otherwise normalize and retain the
   horizontal result. This avoids an undefined yaw while looking straight up or down.
3. Target = headPosition + horizontalForward * Distance + worldUp * HeightOffset. Rotation =
   Quaternion.LookRotation(horizontalForward, worldUp). A page-texture face reads from behind its forward axis;
   the graph's rotation points away from the reader. Test the actual quad's UV orientation too.
4. A summon sets CurrentTarget and CurrentRotation, then Panel.position and Panel.rotation to that target immediately,
   then shows Visible. This is a new
   summon, even if it was already following or pinned. A pin keeps the current pose and remains visible;
   it does not re-sample the head and jump to a new target.
5. On Update only while following, sample the native head again. Keep CurrentTarget while the new target's distance
   from it is within PositionDeadZone; beyond that, move the target to the new point minus the dead-zone distance
   along the difference. For yaw, use Mathf.DeltaAngle between CurrentRotation's yaw and the new target yaw;
   retain CurrentRotation inside AngleDeadZone, otherwise advance its yaw by the signed excess beyond that zone.
   This hysteresis prevents tiny head movements starting and stopping the panel.
6. Smooth toward CurrentTarget with Vector3.Lerp using `1-exp(-FollowRate*unscaledDeltaTime)`, then cap movement by
   Vector3.MoveTowards at MaxSpeed*unscaledDeltaTime. Keep the same head-relative height policy for seated players.
   Rotate upright toward CurrentRotation with Quaternion.RotateTowards, capped by TurnSpeed*unscaledDeltaTime.
   Never copy head pitch/roll.
7. On Player Teleported, if following, resample and place before revealing; do not make a panel sweep across the
   world after its viewer. A pinned panel stays at its pin until summoned again. Reduced-motion mode can pin after
   summoning; use the world's existing comfort setting, and always expose dismiss without requiring two hands.

## Verification

Check on desktop and a headset: summon while looking level, up and down; walk, turn, crouch and teleport; stand
still with hand/head jitter; pin and walk away; summon again; dismiss; revoke permission during a queued summon;
dispose while visible. Measure the resulting distance/height against the world's comfort values. A graph-disabled
test must leave the feature marked unproven: a successful SendToVisualScripting promise confirms dispatch only.
