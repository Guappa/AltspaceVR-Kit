---
name: build-game-props-and-effects
description: "Use when a game needs aimed props, things players build during play, a transition for every visible change of state (Animator states, particle effects ending, tints), shots and hit effects, holding a player still in a pose for a moment (freeze tag, a stun, knocked out, caught), or pools of enemies and particles and what they cost. Asked as: a blaster or bow that shoots, hit effects, waves of enemies."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Build game props and effects

## Aimed props

- A prop the page aims at its targets (a turret) is one skinned mesh on a few bones: Yaw turning it on its mount, Pitch
  tilting it about its axle, each part's vertices on its bone alone. The game sets Yaw and Pitch toward the target; it
  stays one renderer; its material/submesh passes determine the draws
  ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md), Fewer renderers).
  Write its bone names, aim limits and muzzle (relative to the Pitch pivot) beside it
  for the game. A mounted weapon a player aims by hand is a grabbed, jointed body instead
  ([make-grabbables-and-seats](../make-grabbables-and-seats/SKILL.md)).
- Its clips never key the aim bones: Legacy clips write every bone they key, so a Fire clip keying Pitch snaps the aim
  back to level. Put the shot's motion (a kick, a recoil, a string) on bones under Pitch, and it plays along wherever
  the prop is aimed.
- An `Animation` component plays only clips marked Legacy, and an Animator only non-Legacy ones. Moving a model's
  import to Generic for an Animator leaves any `Animation` on it holding clips that never play in the space, which the
  build checklist reports: the builder that adds the Animator removes the `Animation`, and a model kept on an
  `Animation` keeps its import on Legacy. A scene test fails on an `Animation` holding a non-Legacy clip.
- Use one model with an Animator controller when the page chooses an action or its speed. Reach it through
  `GetComponentAsync(BS.Unity.Animator)` and drive parameters, `Play`, `CrossFade` or `SetSpeed` (see [write-the-page-script](../write-the-page-script/SKILL.md)).
  Keep aim bones out of the animated curves so actions leave the page's aim intact. A fixed Legacy action can still
  play from an Animation on the Pitch bone, with relative paths and only the curves below it, restarted by toggling
  that object. Different playback speeds do not require separate models.
- A string or rope between a moving bone and a fixed one stays straight when its vertices blend from the moving end
  (fully on its bone) to the fixed end (fully on the other), shared by distance from the moving end. The same goes for
  a chain holding a hovering prop down: the prop on a Float bone under a fixed Anchor, each chain fading from Float at
  the prop to Anchor at its mount, and a looping clip easing Float up and back over a few seconds. The chain stretches
  with the hover and its foot stays put; two bones and one clip, still one renderer.

## Things built in play

- A build-up effect is a separate model shown only while it plays, then swapped for the plain one, which stays unskinned
  and cheap: the finished model cut into height bands, each on its own bone, popping up in turn from scale zero, with a
  glowing ring riding the build front. Slice the mesh at every band's bottom before sorting faces into bands, or tall
  inner faces (a tower's core) pop up whole with a middle band; then split the edges between bands so no vertex is
  shared. Make it from the finished model's own .blend so the two always match.
- A floating sign that stands for a thing (a hammer over a plot to build on) is that thing's silhouette in that thing's
  colours, the ones the world already gives it elsewhere (the build animation's wood and iron), never one pale colour:
  a symmetric shape in a single tint reads as a blank signboard on a post. Give it what makes it that object and not
  another (a hammer's head offset, a flat face on one side and a peen on the other), tilt it the way the icon is
  usually drawn, and render the outline flat against the ground colour before exporting.
- Drive a growth effect through an Animator state on a holder (scale from nothing, a little overshoot), keeping the
  finished model underneath. Use Always Animate if the holder must reach full size while its child is hidden. A fixed
  Legacy Grow clip may also restart by toggling its holder; that is optional, not a page API limitation.

## State changes

- Every visible change of state has a transition, like a walk blending into a run: an effect's particles, a tint, a
  shell, a health bar, a damage stage, a panel, a barricade going up. Nothing switches from one frame to the next; it
  reads as a bug.
- Use an Animator controller on the object for transitions (an emission ramp, a colour fade, a scale or alpha in),
  driven by page parameters ([write-the-page-script](../write-the-page-script/SKILL.md) has the calls). The controller
  owns durations, exit times and interruptions, with short blends and reversal transitions for a change that comes
  during an entrance or exit. A fixed Legacy effect can also start by toggling;
  neither needs a page loop that sets animation values each frame. A particle effect ends by a clip that ramps
  its emission to zero so the particles already out live out their life; switching the object off kills them at once.
  Where the app has the SDK's `BS.Unity.ParticleSystem`, the page's `Stop()` does the same with no clip.
- A clip animating a colour on an additive material keys its alpha too (to 1, say): an unkeyed alpha goes into the
  renderer's property block as zero, and an additive glow at zero alpha shows nothing.
- Give the same object's Animator an exit state and keep it active until that state finishes. An enter/exit parameter
  with reversal transitions lets a closing object reopen without swapping meshes or snapping poses. A separate closing
  copy is only needed by an existing Legacy setup that switches objects, not by the page API. Keep any such copy under
  the same holder as the original so both share its pose.
- Something that keeps a pose the page set (a weapon's aim, a banner's sway) goes away with the original parts: the
  page moves them into an empty holder whose clip carries them off (a tower sinking into its pad) with
  `SetParent(holder, false)`, which keeps their local pose, then hides them and moves them back once the clip is
  done. The holder rests at the parts' own origin and its clip returns it there after the page has taken them
  back, so parts moved in later never jump.
- For independently controlled tints, the page can ease the active skinned renderer's colour without restarting its
  animation, about ten small steps a second, every character's steps
  sharing one bridge-call budget a tick (the furthest behind first), and snaps it for a character that arrives tinted.

## Shots and effects

- For a catch trigger that counts falling items, pass its colliders to
  `AltspaceVRKit.SceneChecks.CatchTriggerCheck.Report(triggers)`. This opt-in, read-only report casts down through
  each centre and requires a solid collider inside the trigger's height; a failure names the catch to fix. It never
  gates a build. Test edge falls and fast bodies in Play too: one centre ray cannot prove full coverage.
- A shot in flight is a pooled Rigidbody with no collider, launched once by the page with the velocity that lands it on
  the target after a chosen flight time; the page plays the impact when that time is up, so nothing has to collide or
  report back. A falling shot gets a steady spin that tips its nose from launch heading to landing heading.
- Pools hold enough of each shot and effect for every tower to have one in the air, parked under the ground so a burst
  playing at load is never seen; the page takes them in turn and restarts each by switching it off and on (the kit's
  `effectPool(effects, lastsMs).burstAt(point)` in `altspacevr-kit/sdk`: a free one first, else the one playing
  longest, switched off again after its time). A pooled body
  starts hidden (a start-hidden clip, so the SDK still registers it:
  [write-the-page-script](../write-the-page-script/SKILL.md)): switched on while parked it falls under gravity all game,
  a body simulated for nothing, and carries that fall into its first frame when reused, so the shot seems to leave from
  below its muzzle. One pool can serve falling and straight styles if the page sets the body's gravity on each launch.
- The page knows nothing of the scene's colliders: a shot it flies from a held weapon goes through walls unless the
  weapon's graph ([make-grabbables-and-seats](../make-grabbables-and-seats/SKILL.md)) casts along it and sends how far
  it may go. A test shot sent to the page by hand passes that distance too; 0 flies the full reach,
  through the ground.
- A loosed projectile is the size of the one the weapon shows loaded, its tip at the shot's start: a longer one reaches
  back past the grip and seems to leave from beside the hand. Measure both against each other after scaling a weapon.
- A thrown shot (a bottle from a mounted launcher) arcs, so its weapon carries a launch speed in the world's shared shot
  data, the page tests hits along the curve and lands it on the ground (the kit's `looseLob`), and the aim line is a
  dotted curve with no script: each dot's hanger rides the barrel at the distance the throw covers by its moment, a
  Rotation Constraint to the still mount holds the hanger level, and the dot hangs gravity's drop below it, so the curve
  stays true at every tilt and turn. The editor evaluates constraints only in Play mode; level the hangers by hand to
  judge the line in edit-mode renders. A mount that turns all the way round has its joint's turn axis Free.
- Lightning is a zigzag of unit length along +Z, which the page places at the caster, turns to the target and stretches
  by the distance; the zigzag's sway is in metres across, so it stays jagged at any reach.
- In a low-poly world particles are small solid palette meshes (a chip, a puff, a splinter): they match the faceted look
  and cost no overdraw on Quest. Another style may need soft sprites; keep them few and small on screen, and measure
  their overdraw on a Quest. Size the solid ones in metres from a 1 m mesh, shrink them to nothing over their life
  instead of fading, and aim a burst's cone (it looks along +Z) up from the ground.
- Thousands of particles, collisions against depth or trails are a VFX Graph effect, in worlds only, driven from a
  script graph (Play, Stop, SendEvent, exposed properties set from the graph, never Property Binders, which the world
  check refuses). It runs on PC and Quest 3, so a world that also targets Quest 2 keeps a Particle System for it behind
  a platform filter ([build-for-each-device](../build-for-each-device/SKILL.md)). Keep Capacity to what the effect needs
  and its Bounds tight so it culls out of view
  ([VFX Graph](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/vfx-graph.md)).
- Something read from every side (a health bar) is flat plates under the SDK's BS Billboard, turning about Y alone with
  smoothing 0, so a bar on a walking enemy turns with it and never shows its edge while catching up (a menu read up
  close takes a little smoothing instead: [write-the-page-script](../write-the-page-script/SKILL.md)); the app turns it
  to each viewer with nothing from the page. It faces the camera with its -Z side (the billboard points +Z away from the
  viewer), and anything drawn in front of a backing stands a couple of centimetres toward the viewer, past where a
  headset's depth buffer would let the two fight.
- A file of several meshes keeps each mesh's own name only if the export copies take the originals' names; Unity finds
  a particle's mesh by that name.

## A player held still

Freeze tag, a stun, being knocked out or caught, a still pose for a photo: [hold-a-player.md](hold-a-player.md) holds a player in a
pose with a hidden seat, wherever they are, and sets them down safely.

## Pools, enemies and particles

- Every pre-placed object is paid at load, switched off or not: Meta measured scene activation on Quest 2 growing
  linearly with the GameObject count, inactive empties costing as much as active objects, particle systems more than
  mesh renderers, and fewer roots activating faster
  ([Avoiding hitches when loading scenes](https://developers.meta.com/horizon/blog/avoiding-hitches-when-loading-scenes-in-unity/)).
  Size pools to the staged worst case, not past it, and keep one copy of a model per pooled body, its shadow card a
  child of it ([light-a-world](../light-a-world/SKILL.md), Who receives what).
- Pooled enemies, shots and corpses get no colliders
  ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md)).
- Keyframes: scale curves cost more than position and rotation; a constant curve equal to the scene's value doesn't write.
- A one-shot Legacy clip (a grow, a pop, a settle, a sink) uses WrapMode.Once, never ClampForever: a ClampForever
  state never stops, so every object left grown re-writes its last frame each frame for the rest of the session.
  Once stops on its last key (check that key is the rest pose), and switching the object off and on still
  restarts it. Measured in the editor with every road piece built: 83 clips sampling, legacy animation 0.16 ms a
  frame; with Once, 9 and 0.11 ms.
- A health bar's backing and fill add renderer submissions, so check its cull distance with
  [measure-performance](../measure-performance/SKILL.md): in a staged
  worst case of 40 hurt enemies on one road, bars seen within 8 m added 20 draws to 164 and within 25 m added 80, with
  no change in SetPass calls (one material). Those are measured results for that setup, not a per-plate draw guarantee.
- Particles cost overdraw first. Their automatic culling only works in procedural mode, which world-space simulation, rate
  over distance, gravity curves or script edits break; keep counts and sizes small, and prefer a mesh with a short clip.
- A particle system serialized in a scene costs about 115 KB of YAML (measured on SDK 4.0.37), so a pool of a few hundred (every pooled shot,
  impact, trail and coat) makes the scene tens of megabytes and GitHub refuses a file over 100 MB. Build each distinct
  look once as a prefab and make every pool member an instance of it, renamed; the scene then stores a reference and
  the few overrides (position, rotation, shape size). Name the prefab by a hash of its settings so a changed look
  makes a new prefab instead of silently editing the ones other members use.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/seats.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
