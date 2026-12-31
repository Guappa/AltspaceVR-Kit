# The drive graph of a mount

One Script Machine on the body. Every node must be on the app's allow list, which Play mode doesn't enforce, so build
with the Builder's checklist on
([Visual Scripting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)).

- Messages: one On BullSchript Callback Received for each name in `MountGraphMessage` (`altspacevr-kit/features`, the
  one list of what `wireMounts` sends), filtered by its Return ID, `<graph>:<message>`, `<graph>` being the mount's
  entry in `wireMounts`' `graphs`: `ride`, `home`, `claim` and the page's intents in `DRIVE_INTENTS` (from the desktop
  keys, or a control the world sends through `mounts.steer`).
  `scene.SendToVisualScripting` reaches only the graph on the sender's own machine, so only the rider's graph hears
  intents ([space browser](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/space-browser.md)). The
  value comes as JSON text: read it with String To Float Invariant Culture (`ParseStringInvariant` on the allow list)
  into a float variable, never a parse that follows the player's locale and reads a decimal comma.
- Variables: declare every variable the messages set and the controller's reads fill as Object variables on the graph, and
  put them back to zero whenever nobody rides. In the app a graph that touches an undeclared variable throws "Variable
  not found" every step and the drive stalls.
- `ride` 1: every input variable (the page's intents and the controller's sticks, triggers and grips) to zero, Take
  Ownership on the Synced Object, then the seat's Sit member; `ride` 0: clear `riding` first, then its Stand member,
  and every input variable back to zero
  ([player setup](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)). A value left
  from the last ride spins the mount the moment it is ridden again; the page sends every intent as zero beside both.
  Keep a `riding` variable beside them.
- `claim`, which the rider's page sends once a second while riding: Take Ownership again. A claim made while the seat
  settles can be lost, and the first ride after load then stalls with the body owned by someone else.
- The controller, which only the graph reads (required: the page sends no VR input): On Controller Axis Update and On
  Controller Button Pressed and Released (On Trigger Axis Update for `throttle`), acting only while `riding`, since
  every device's copy hears its own player's controller and only the rider's graph hears `ride` 1. Pick the scheme's stick by `Hand Side` and its
  buttons by `Button Type`
  ([triggers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md), Controller
  buttons; [enums](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/enums.md)) into input variables
  of their own, beside the ones the page's messages set, and drive by whichever of the two is further from zero on each
  axis (a button by either). So the page's intents still steer when present: the desktop keys, and a world's own
  control (a wheel the rider holds) that sends its intents through `mounts.steer` while held. Read in the graph, the
  ride has no page lag and no gap while the page waits to send a change. The exit buttons stand the rider as the next step says.
- The rider leaving on their own (a jump off, or the exit button the graph reads standing them): the trigger volume `home` uses sees the
  local player leave (On Trigger Exit, Is Local User) while `riding`; clear `riding` and the inputs, Stand, and send
  Send Page Message `<graph>:left` with the body as its Target. The seat reports no event of its own and the page hears
  nothing of a jump off, so without this the rider walks away with their controls still blocked. The page hears it on
  the body (`wireMounts`' `bodies`), gets off and lifts every block
  ([write-the-page-script](../write-the-page-script/SKILL.md) owns graph-to-page messages).
- On Fixed Update, only while `riding`: the seated rider drives on the seat alone, as Do I Own can read false for a
  while after getting on and would hold the first ride still (`claim` brings the ownership). Read the live `linearVelocity`, push along the body's forward
  toward the target speed (`moveY` times the forward speed, a slower one backwards) with AddForce, cancel sideways
  slip with a second force so it follows its nose, and set the yaw rate from `turn`. Ease the force so a full stick
  reaches top speed over about a second rather than at once.
- A body on a frictionless physics material (so it doesn't drag or snag on the ground) has nothing but that sideways
  force holding it to its heading: leave it out and a turn swings the nose round while the body drifts on the way it
  was going, and no turn holds
  ([physics](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/physics.md)).
- Steer by curvature, not a fixed rate, so it turns in place slowly, tighter with speed, and never past its grip: yaw
  rate = `turn` × min(max(standTurn, speed / k), grip / speed) while moving, and `turn` × standTurn standing still,
  speed being the horizontal speed. standTurn (radians a second) is the slow turn in place, k (metres) the tightest
  circle it turns at walking speed, and grip (metres a second squared) the most sideways pull it takes: the grip cap
  comes last, so at speed the rate falls as grip / speed, speed × yaw rate never passes grip and a galloping mount
  can't spin out.
- On low-grip surfaces, reuse the player's underfoot test, grip value and glide-sound unit
  ([configure-world-settings](../configure-world-settings/SKILL.md), Surfaces players cross), with the vehicle's own
  braking scale; keep the response in the drive graph.
- Jump, on a mount that jumps (its seat's Unseat On Jump off): on `jump` turning 1, a short ray down checks the ground and a cooldown stops a second jump in the air; then one
  upward velocity change (AddForce, VelocityChange). Never write the whole velocity, which throws away the speed the
  body had ([physics](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/physics.md)).
- Riderless and owned: brake the horizontal velocity to nothing, so a mount whose rider's app closed doesn't coast on
  across the world for whoever inherits it.
- Never set linear or angular velocity on a kinematic body; guard velocity writes, including braking and going home,
  with a dynamic-body check ([physics](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/physics.md)).
- `home`: first check the seat is empty (a trigger volume around it counting players in with On Trigger Enter and out
  with On Trigger Exit) and do nothing while anyone sits or when already there; then Take Ownership, zero both
  velocities, MovePosition and MoveRotation to the home marker. The page sends it only with nobody aboard, since a
  vehicle jumped in one step throws its riders
  ([seats](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md)).
- Animation, on every copy: On Update, the distance the body moved since the last frame over the frame's time sets
  the Animator's `Speed`. Copies a player doesn't own are kinematic and follow the owner, so their Rigidbody has no
  speed to read, and motion read this way keeps a mount pushing against a wall from galloping in place. Ease it on
  every copy, the owner's too, over a few frames, and cap it no lower than the sprint speed: a kinematic copy moves in
  the steps its updates bring, so the raw number jumps frame to frame, and a cap under the sprint clips the top gait,
  and either flickers the blend tree between gaits. Write Animator values only while the visual is shown and the
  Animator enabled; writing to hidden or disabled Animators fills the app's log with warnings every frame.
  Match each clip's stride to the speed it plays at ([build-characters](../build-characters/SKILL.md)).
- Sound: hoof, wheel or engine loops play on awake and loop from load, and the graph eases only their volume and pitch
  from the same eased speed, silent at a standstill. That is what has been shown to work in the app; we recommend it
  over playing, stopping or swapping clips from the page. A faster gait's loop starts its band at a speed the mount
  actually reaches (check it against the top speed it rides at), or it never sounds. Loops themselves:
  [make-sounds](../make-sounds/SKILL.md).
