# Reflections: every room mirrors itself

Reflection probes are the cheapest way to make a world look finished: a baked probe is a cubemap captured once at bake
time, so every glossy floor, tabletop, window, metal fitting and polished prop shows the room around it for one texture
read, with no live camera. With one, the shine matches the room, objects look grounded and the baked light reads as real.
Without one in range a surface shows the scene's default reflection instead, so an indoor floor glows with sky colour and
metal looks pasted on.

Simple Lit ignores metal and only shines under realtime or mixed lights, so metal on it reads flat. A prop that comes out
white, washed out or see-through has a geometry or material fault, not a lighting one (Generated models in
[generate-models](../generate-models/SKILL.md)).

Contents: [A box probe for each room](#a-box-probe-for-each-room), [The default picture follows the player](#the-default-picture-follows-the-player), [Check it](#check-it), [Outdoors](#outdoors).

## A box probe for each room

Lay out reflection probes by room, one baked box-projected probe per room:

- Put the probe in the centre of the room, and size its box so each face just touches the walls, the floor and the
  ceiling: the box is the room. Box projection treats the captured cubemap as lying on that box rather than infinitely
  far away, so a wall's reflection grows as a player walks up to it and a floor reflects the doorway where it really is
  ([box projection](https://docs.unity3d.com/6000.2/Documentation/Manual/AdvancedRefProbe.html)). A box smaller than the
  room bends reflections inward and leaves the edges in the next probe; a larger one makes them slide as players move.
- Turn on Box Projection on the probe (the URP asset already has it on; see
  [start-a-world](../start-a-world/SKILL.md)). Box Size and Box Offset set the box; the probe's own position is where the
  cubemap is captured
  ([Reflection Probe inspector](https://docs.unity3d.com/6000.2/Documentation/Manual/class-ReflectionProbe.html)). In a
  tall room keep the box on the walls and move the capture point down toward a standing player's eye height with Box
  Offset, so reflections are seen from where players look.
- An L-shaped or open-plan room takes one box per rectangular part, each fitted to its own walls and meeting the next at
  the opening. A corridor gets its own long box.
- Type Baked, so the probe costs nothing at run time. Realtime probes re-render the scene six times per refresh and are
  for nothing a Quest world needs; a reflection that must show something moving belongs on a cheap trick (an animated
  texture), not a live probe.
- Resolution 128 for most rooms, 256 where a large mirror-like surface (a polished floor, a glossy bar top, a still pool)
  shows it sharply, 64 for rough surfaces and small side rooms. Higher costs memory and download for detail a rough or
  normal-mapped surface blurs away; judge each room by what its shiniest large surface shows.
- Keep HDR on where bright lamps or windows should glint; a room lit softly loses little without it.
- Shadow Distance and Clipping Planes: the near plane low enough that furniture beside the probe isn't clipped, the far
  plane past the box's farthest corner. Clear Flags Skybox where windows show sky.
- Culling Mask: the room's static geometry and props, without players, page panels, sky effects or anything that moves.
  Only objects marked Reflection Probe Static are captured by a baked probe; mark the walls, floor, ceiling and fixed
  furniture.
- Intensity 1 in a room whose baked light is right; a probe that reads too bright is a lighting fault to fix in the bake,
  not with Intensity.
- Importance above any larger outer probe the box sits inside, because where boxes overlap Unity takes the
  higher-Importance probe alone instead of a blend of the two; keep the Blend Distance short (well under half the box),
  or no surface gets the room's full reflection
  ([reflection probes](https://docs.unity.com/en-us/engine/6000.0/manual/lighting-overview/lighting/reflection-probes/introduction)).
- Keep boxes from overlapping beyond a doorway: Meta finds probe blending too costly for Quest's frame budget
  ([Forward+ on Quest](https://developers.meta.com/horizon/documentation/unity/unity-forward-plus-rendering/)), and the
  app keeps blending on, so each overlap costs every pixel inside it.
- A renderer takes its probe from where its bounds' centre sits, so a floor or wall mesh running through several rooms
  shows one room's reflection everywhere: split it at the doorways.
- Rebake after moving anything a probe sees: the cubemap keeps the old room (Bakery renders the probes as part of its
  bake: [Settings live in code](baking.md)).

## The default picture follows the player

A scene has one default reflection for the whole world. On PC the app's PBR shader reads only that, never a probe, while on
Quest it reads the nearest probe
([shader lighting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md#lighting)). A mirror item built with a Forward+
renderer behaves the same in a world drawn with Forward. Left alone, that default is Unity's black cube or the sky, so
metal turns black, and a mirror shows the outdoors in every room however good the probes are. A painted gradient there
only hides it: the mirror then shows no room at all.

- Once every room has its probe and the scene is baked, run `Tools/AltspaceVR-Kit/Lighting/Make reflections follow the player's room`
  (`AltspaceVRKit.Environments.RoomReflections.Build()`). It adds one object, `RoomReflections`, with one graph that looks four times a second which probe's box the
  player's head is in and puts that probe's picture in the default, on that player's own device. Nothing is synced.
- Where boxes overlap, the probe with the higher Importance wins, then the smaller box. In a doorway, between two boxes, the
  last room holds until the player is half a metre out of it, provided its Importance is above the outdoor probe's.
- Outside every box the default shows the widest probe's picture, usually the outdoors. A custom picture of your own set
  as the scene's default before the run is kept for that instead.
- Run it again after every bake and after adding, resizing or removing a probe, then save the scene.
- It follows the viewer, not the item: a mirror seen through a doorway, from another room, shows the viewer's room.

*Needs an app test:* the default picture changing in the app on PC and on Quest, and a player's own mirror item. The
rest works in Play mode (seen on SDK 4.0.50).

## Check it

- `KitRuleReport.Report()` ([test-in-play-mode](../test-in-play-mode/SKILL.md)), names under
  `room-reflections` shiny surfaces with no probe, with probes off, mirroring a neighbouring probe, or standing indoors under
  an outdoor probe; under `indoor-probes` those without Box Projection; under `probe-pictures` those without a picture; and under
  `default-reflection` a default picture that follows no one or an old set of probes. A shiny thing
  that moves is checked where it stands in the scene.
- Then look: carry a ball on URP Lit at Metallic 1 and Smoothness 1 from room to room in Play mode. It shows only what it
  reflects. That ball reads the probes. For the default picture use a second one with its Reflection Probes set to Off,
  which reads only the default. Both show the room you stand in.
- A pane, a picture frame or a cabinet door that mirrors the wrong place stands where another probe's box reaches it, or
  in a room without a probe: give the room its own probe, of higher Importance than the one outside.

## Outdoors

Outdoors there are no walls to fit, so choose by the look:

- Without box projection the cubemap sits at infinity: right for sky, distant hills and water, and for shiny props in
  open ground, where reflections should not shift as players move. One probe at eye height in the middle of the play
  area, its box covering the area, is usually enough.
- With box projection, fit the box to what encloses the space: a courtyard's facades, a street's buildings, a clearing's
  tree line. Nearby walls then reflect where they stand on wet paving or glass; a box larger than the enclosure makes
  them drift, smaller bends them.
- Try both, look at the shiniest ground and the biggest glass from where players walk, and keep the one where
  reflections stay put. A large open world mixes both: plain probes over open ground, box probes in its plazas, each
  plaza's Importance above the open one.

Every window pane shares one glass material: a light tint at low alpha with plain alpha blending. Preserve Specular
Lighting (premultiplied alpha) adds reflections at full strength, and a pane outside every probe box takes whichever
probe's blend zone reaches it, so such panes read milky and brown beside clear ones.

Reflection probes capture everything their culling mask includes. Sky effects (the aurora) sit on a user layer every probe culls out (the SDK's
[layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md) page); a probe that sees them paints their colours into glossy surfaces all over the interior, and the old colours stay
in the live build until a rebuild.
