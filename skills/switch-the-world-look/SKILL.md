---
name: switch-the-world-look
description: "Use when a world changes its whole look in play: named presets (day, night, winter, a party), a season and weather changer other systems subscribe to, season or weather changed events with current state for late joiners, one-shot effects (fireworks, confetti), who may switch (owner, named players, owner grants, schedules by time or date), the environment graph fading fog, ambient, sun, global shader values, sky and particles, the shader coat (snow on upward faces, wet, tint, glow), night for a baked world by tinting its baked light, and snowfall that follows each player. Also what a look can't reach (players' own objects and avatars) and its Quest budgets."
metadata:
  category: "lighting"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Switch the world look

A look is data the page holds; one record in space state says which look the room shows and since when; the scene's
environment graph fades between them. The page decides when, the graph carries the fade, and nothing runs per frame
once a fade ends. Lighting the world itself (bakes, probes, the lights a look adjusts) is
[light-a-world](../light-a-world/SKILL.md); the sky, fog and far scenery a look starts from are
[build-a-landscape](../build-a-landscape/SKILL.md) and
[show-the-outdoors-through-windows](../show-the-outdoors-through-windows/SKILL.md). A switch players press that changes one
area a while later is in [make-parts-and-switches](../make-parts-and-switches/SKILL.md).

## Presets as data

`wireEnvironment` in `altspacevr-kit/features` takes a `base` look naming every channel the world changes, at the value
the scene is saved with, and presets that override some of them:

```ts
import { wireEnvironment } from "altspacevr-kit/features";

const look = await wireEnvironment(scene, store, room, {
  path: "plaza.look", tag: "plaza-look", graph: "environment",
  skies: ["clear", "stars"], particles: ["snowfall"], effects: ["fireworks", "confetti"],
  base: {
    fog: { colour: "#9fb4c8", density: 0.012 },
    ambient: { colour: "#c8d0d8" },
    sun: { colour: "#fff1dc", intensity: 1.1, rotation: [50, 30, 0] },
    sky: "clear",
    shaderFloats: { _Frost: 0 },
    particles: { snowfall: false },
  },
  presets: {
    day: {},
    night: { fog: { colour: "#0b1020", density: 0.03 }, sun: { intensity: 0.05, rotation: [-20, 30, 0] }, sky: "stars", fadeSeconds: 8 },
    winter: { shaderFloats: { _Frost: 1 }, particles: { snowfall: true }, fadeSeconds: 12 },
  },
  initial: "day",
  switchers: { uids: ["uid-of-an-event-host"], ownerGrants: true },
});
look.switchTo("night"); // { sent: true } or { sent: false, refusal, explanation }
look.fire("fireworks");
```

- Save the scene in the base look, so the editor and a bake show what a player first sees, as the page's own start
  colours do in [light-a-world](../light-a-world/SKILL.md), Light the page recolours.
- A preset may only change channels the base names; the page refuses options a graph couldn't show and names every
  problem at once.
- Keep fog on in every look and change only its colour and distances: a scene saved with fog off strips the fog
  variants from its shaders ([build-a-landscape](../build-a-landscape/SKILL.md)), so no graph can
  bring it back.
- Use one fog mode across presets: density drives exponential fog, start and end drive linear fog
  ([Unity's fog settings](https://docs.unity3d.com/Manual/lighting-window.html)).
- Name skies, particle systems and effects in the order the graph's lists hold them.

## Seasons, weather and subscriptions

Use the same `wireEnvironment` for a season/weather changer. Put optional `season` and `weather` names on each
preset beside its look channels; names, combinations and durations belong to the world. Nothing parses the preset's
name or assumes a calendar, climate or list of seasons. A preset without a label reports `null` for that field,
including after one that had it. Every combination is one preset, switched through the same owner permissions and
schedule as any other look. For example, inside the coat example's presets below:

```ts
dry: { season: "warm", weather: "clear" },
rain: { season: "warm", weather: "rain", shaderFloats: { _KitWetness: 0.8 }, fadeSeconds: 30 },
snow: { season: "cold", weather: "snow", shaderFloats: { _KitSnowAmount: 0.55 }, particles: { snowfall: true }, fadeSeconds: 20 },
```

`look.view()` includes `season` and `weather`. `look.subscribe(listener, field?)` delivers immutable
`EnvironmentState` values `{ preset, season, weather }`; the listener receives `(current, previous)`. It runs
immediately with the current state and `previous: null`, so a late joiner or a system wired later initializes
without waiting for a change. Then it runs only when `field` changes: `"preset"` by default (every look change),
`"season"` for season-changed events, or `"weather"` for weather-changed events. Each call returns its own unsubscribe;
`look.dispose()` clears all subscriptions, and subscribing after disposal does nothing. A throwing listener is
reported and does not stop other listeners or the look. These are state updates, never a replay of past events.

```ts
const stopSeason = look.subscribe((current) => {
  void scene.SendToVisualScripting("ground:frozen", current.season === "cold");
}, "season");
const stopWeather = look.subscribe((current) => {
  void scene.SendToVisualScripting("ambience:raining", current.weather === "rain");
}, "weather");
// When those systems are removed:
stopSeason();
stopWeather();
```

Wire after `unity-loaded`: the SDK's **On BullSchript Callback Received** listens for these Return IDs, with a
boolean arriving as `true` or `false` text
([visual-scripting/javascript.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)).
The SDK provides this bridge and shared values; the kit adds preset labels and subscriptions over its existing
record. A listener sends a decision once; its graph carries physics, movement, sound fades or visual transitions.
Keep snow, wetness, fog and particles in `EnvironmentGraph` and Coat Lit as below. There is no second weather record,
page polling loop or page-driven fade.

Labels describe the **target preset as soon as its record is followed**, not the blend halfway through a fade.
The graph still fades from the current blend and switches particles at its midpoint; a subscriber must not start
those same particles. For a dependent effect that must align with the fade, extend the scene graph using its look
payload timing. Grants, effects, duplicate records and fade progress cause no subscription calls. Subscriptions
inherit the shared record's host-handover limits below, so they are not proof for rewards or access decisions.
*Needs an app test:* wire a world's dependent graphs, switch season and weather separately, interrupt a fade, join
mid-fade and hand over the host; verify each graph initializes and changes alongside the existing look.

## The shared record and late joiners

The host keeps one record at `path`: the preset, the previous one, the look players saw when the switch landed (`from`,
four numbers a channel), the fade's start stamped on the host's clock and its length, the schedule entry last applied,
a count of effects fired and the owner's grants. Every page works out how far the fade has got and sends its graph
the blend at that moment and the seconds left, so:

- A late joiner lands on the blend everyone else sees and fades on from there; a sky or particle switch still lands at
  the fade's own midpoint.
- A switch in the middle of a fade turns round from the blend players see, never from the last target, so nothing
  jumps.
- An effect goes out from the host as a one-shot, and a page runs it only when its sender is the host the room knows;
  a record carries none, as anyone can write one. A page that misses the one-shot misses the effect, and a player who
  arrives afterwards never sees it.
- Presses made together go one at a time, each once the record shows the last answered: the last of several switches,
  and every effect, grant and revoke in the order pressed. Each player counts their own effects, and the record keeps
  each player's last one served, so two players firing at once both get theirs and each page knows its own landed.
- The fade's start follows the kit's rule for stamps from a sender's clock (heard live, it counts from now; read on
  joining, as it stands), as in [write-the-page-script](../write-the-page-script/SKILL.md), Shared time.

## Who may switch

Requests go through the host like every kit request, and the host decides from what the app vouches for, never from a
page's own claim:

- **The owner**: the app marks a one-shot from the world's owner `fromAdmin`, which no page can fake; on the host's own
  page the kit asks the app whether this player owns the world (`ownsWorld`). `isSpaceAdmin` comes from each player's
  own app and decides nothing ([share-state-and-sessions](../share-state-and-sessions/SKILL.md), Verifying a host or a
  role). Set `switchers.owner: false` to leave the owner out.
- **Named players**: `switchers.uids`, fixed in the page's code.
- **Players the owner grants in play**: with `switchers.ownerGrants`, the owner's `grant(uid)` and `revoke(uid)` go to the
  host, which serves them only from the owner, shows the list in the record and announces it to every page by one-shot.
  The record is a key the host guards, so a page that writes it directly is put back. The host decides only from the
  list it served or heard announced by the host the room knows, never from the record's. Protected space state would
  also hold a list only the owner and moderators write, but the kit's store doesn't yet tell a protected value from a
  public one at the same key.
- **A schedule**: `schedule.entries` of presets by `hours` (`"HH:MM"` to `"HH:MM"`, wrapping midnight) and `days`
  (`"MM-DD"` to `"MM-DD"`, wrapping the new year), first match wins, `otherwise` outside them all, read on the host's
  clock with `utcOffsetMinutes`. The host switches at each boundary; a switch by hand holds until the next one.
  `utcOffsetMinutes` is fixed, so summer time takes entries of its own.

### Limits of a host handover

Space state doesn't say who wrote a value, so the kit can't tell the outgoing host's last record from one any player
wrote in the same moments. A new host takes on only the look of a newer record that lands in its first seconds (the
preset and its fade), never its switchers, and builds who may switch from what it trusts: the owner's own requests
(`fromAdmin`), `switchers.uids` in the page's code, and the owner's grants as the host last announced them. Each
announcement carries the whole list and the number of the change it follows, which the record shows too; a page that
never heard the latest number (it joined after, missed the one-shot, or a record names a number no host announced) may
have missed a revoke, so it hosts with no granted switchers and the owner grants them again. A grant can be lost over a
handover; a revoke never is. In the
gap before a new host takes over, any player can change the look the room shows, never who may switch or an effect; the
new host carries that look on.

A refusal comes back from `switchTo`, `fire`, `grant` or `revoke` with an explanation the world can show; the host
logs every request it turns down. In Play mode the owner is the World owner picked in the
[local multiplayer](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md) window; confirm the owner's controls once in the
published world.

## The environment graph

The Unity package's `AltspaceVRKit.Environments.EnvironmentGraph` builds a script graph asset from code with only
nodes the app runs: `Build(new EnvironmentGraph.Settings { graphName, graphPath, skies, particles, effects }, holder)`,
or `Tools/AltspaceVR-Kit/Build environment graph on selection`, which leaves the lists for the Inspector.

- Put it on an empty object that stays active. Its Skies, Particles and Effects object variables hold the sky materials
  and particle systems in the page's order; `graphName` is the page's `graph`.
- The page sends `<graph>:look` with the look as text (the format, the seconds left, where the switch lands, then per
  channel its kind, its shader property and its from and to values). `EnvironmentGraph.cs` and the page's `look.ts`
  share the layout, and the kit's tests hold them to it.
- The graph parses the text once into lists, then fades in a coroutine: each frame it blends every channel and sets
  the fog colour and distances, the ambient colour and intensity, the scene's sun light (its colour, intensity and
  rotation), global shader floats and colours, and at the midpoint the skybox and each particle system on or off.
  When the fade ends it stops; a newer look stops an older fade the next frame. `<graph>:effect` plays the effect's
  particle system.
- The members it uses are on the app's list (the SDK's Visual Scripting page, Build validation); run the Builder's
  checklist after building it.
- A skybox material can't blend into another, so the graph swaps it at the midpoint. For a sky that blends, use one
  sky material whose shader mixes its looks by a global float, and give that float as a shader value in the presets.
  A sky dome that doesn't use the skybox takes its colours from global shader values the same way.
- Ambient from the skybox isn't recomputed when the sky changes, so a world that switches skies lights its ambient
  from a colour or gradient, which the presets set.
- The scene's sun is `RenderSettings.sun` (Lighting window, Sun Source); a baked sun keeps its bake, so its colour and
  rotation change only realtime light and shadows. A preset doesn't swap lightmaps; night over a bake is a tint
  ([Night for baked worlds](#night-for-baked-worlds)).

## The coat: snow, wet, tint and glow

The Unity package ships `Shaders/KitCoat.hlsl`, an include for a world's own URP shaders, and `AltspaceVR-Kit/Coat Lit`,
a lit shader that uses it. A world may draw its scenery with its own shaders; a hand-written one passes the eye through
for single-pass VR, as Coat Lit does
([components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md), Custom
shaders in VR). The coat reads these global shader values, which presets set like any other:

| Global | Preset field | What it does |
| --- | --- | --- |
| `_KitSnowAmount` | `shaderFloats` | How far snow reaches down from surfaces facing straight up: 0 none, about 0.5 floors and gentle slopes, 1 down to walls. |
| `_KitSnowSoftness` | `shaderFloats` | How wide the snow's edge fades, in the same facing scale: 0.05 crisp, 0.3 soft. |
| `_KitSnowNoise` | `shaderFloats` | How much the material's noise map breaks the edge; needs Snow Noise on the material. |
| `_KitSnowColour` | `shaderColours` | The snow's colour; alpha is how much of it, so unset snow is white. |
| `_KitWetness` | `shaderFloats` | 0 dry to 1 soaked: darker albedo, glossier surface; none under snow. |
| `_KitTint` | `shaderColours` | Multiplies albedo by the colour; alpha is how much. |
| `_KitGlow` | `shaderFloats` | The material's own emission grows by this much: 0 as made, 2 three times as bright. |
| `_KitBakedTint` | `shaderColours` | Multiplies baked light (lightmaps and probes) by the colour; alpha is how much. |

A global no preset names stays zero, and zero is always no coat, so a world turns on only what it uses:

```ts
base: {
  shaderFloats: { _KitSnowAmount: 0, _KitSnowSoftness: 0.15, _KitWetness: 0, _KitGlow: 0 },
  shaderColours: { _KitTint: "#ffffff00", _KitBakedTint: "#ffffff00" },
  particles: { snowfall: false },
},
presets: {
  day: {},
  rain: { shaderFloats: { _KitWetness: 0.8 }, fadeSeconds: 30 },
  winter: { shaderFloats: { _KitSnowAmount: 0.55 }, particles: { snowfall: true }, fadeSeconds: 20 },
  party: { shaderColours: { _KitTint: "#ff9ad5ff" }, shaderFloats: { _KitGlow: 2 } },
},
```

- **Coat Lit** is a URP shader for light-mapped scenery that takes the coat and the night tint. The BS/Mobile shaders
  read a bake too from SDK 4.0.46, but no kit global
  ([shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md), Lighting). It
  takes BS/Mobile/PBR's property names and meanings
  ([shaders/pbr.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/pbr.md)): a material keeps its
  values moving between the two, which keeps a world's scenery and its moving props on one set of maps, and lets
  scenery that needs no coat or night tint move to BS/Mobile/PBR. Its keywords
  follow its values as BS/Mobile's do, so a map left empty costs nothing. It adds Weather Reach (0 under a roof: no
  snow or wet there, still tint, glow and night) and an optional Snow Noise map, sampled once in world space. Snow
  settles by the mesh's slope, not the normal map's. Switching to BS/Mobile/PBR in the Inspector runs the SDK's
  conversion, which takes a mask map only from a URP metallic map, so set Mask Map and Occlusion Strength again after
  it; setting the material's shader from a script keeps every value.
- **A hand-written shader** includes
  `Packages/com.altspacevr-kit.creator-tools/Shaders/KitCoat.hlsl` and, before lighting, calls
  `KitApplyCoat(normalWS, noise01, weather, albedo, smoothness, metallic, emission)` with the world normal, 0.5 when it
  has no noise, its own weather reach, and its surface values, which the call changes in place. For night, after it
  samples baked light: `bakedGI = KitTintBakedLight(bakedGI)`. Never declare a `_Kit` global in the material's
  properties or its `UnityPerMaterial` block: a material value hides the global.
- **A Shader Graph** takes the coat through a Custom Function node in File mode: Source `KitCoat.hlsl`, Name `KitCoat`,
  inputs `NormalWS` (Normal Vector, World), `Noise`, `Weather`, `Albedo`, `Smoothness`, `Metallic`, `Emission`, and its
  four outputs to the master stack. Leave the `_Kit` globals off the Blackboard. A Lit graph adds baked light itself, so
  `KitBakedTint` can't reach it; lightmapped scenery that must darken at night uses Coat Lit. The kit ships no
  subgraph: a `.shadersubgraph` is Shader Graph's own serialized file, tied to its version, while the node reads the
  include directly ([Unity's Custom Function node](https://docs.unity3d.com/Packages/com.unity.shadergraph@17.0/manual/Custom-Function-Node.html)).
- The coat is arithmetic only, no branches, and reads no texture but the optional noise.
- Flat-shaded scenery passes the face's true normal (its own flat normals, never smoothed ones, which tilt a wall's
  edges up) and keeps the snow a threshold (`_KitSnowAmount` at about 0.5 or less, a small softness), so a wall leaning
  a few degrees takes none. Roofs take their own even coat, a snowed variant of the roof material swapped as in the
  fallback below, since a slope mask leaves a pitched roof patchy.
- Glints (snow sparkle) are sized in screen space, a fixed 1-2 px each (measured on SDK 4.0.46), fading out with distance. Glints on world-space
  cells change size with distance: large blotches up close or none at all far off.

### Moving URP Lit materials to Coat Lit

Switching a material's shader from URP Lit to Coat Lit in the Inspector keeps every value the two share by name: base
map and colour, alpha clipping, Metallic, Smoothness, Occlusion Strength, normal map, emission and the reflection
toggles. The maps don't line up: URP Lit reads a Metallic Map (R metallic, A smoothness) and an Occlusion Map (G),
Coat Lit one Mask Map. Packing two textures into one is a choice of size, compression and colour space a shader switch
can't make safely, so Coat Lit leaves it to you and logs a warning naming each map the material had:

- Pack one texture: R from the Metallic Map's R, G from the Occlusion Map's G, A from the Metallic Map's A (or the
  Base Map's alpha where URP took smoothness from albedo). A channel with no map is white. Use an image editor's
  channel compose or the texturing tool the maps came from.
- Import it with sRGB off, set it as Mask Map, and set Metallic to 1 where URP had a Metallic Map: URP took metallic
  from the map alone and ignored the slider, while Coat Lit multiplies the two.
- A specular-workflow material has no metallic to pack; set Metallic and Smoothness by eye.
- The old map references stay in the material's saved properties, so switching back to URP Lit finds them again.

Emission bakes into lightmaps as URP's materials do: while a material's emission isn't black, the foot of its
Inspector shows the Global Illumination mode. A material set to None stays out of the bake whether its emission is on
or off.

### What takes the coat, and what can't

Which shaders moving things and scenery use is [build-for-each-device](../build-for-each-device/SKILL.md), Shaders;
the coat follows from it.

- **Takes the coat and the night tint:** a world's static, light-mapped scenery on Coat Lit, or on a creator's own URP
  shader or Shader Graph with the include, as above.
- **Can't:** anything on a BS/Mobile shader, so moving props, every Safe version and avatars. Those shaders come with
  the app and read no kit global: from SDK 4.0.46 they read a bake
  ([shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md), Lighting) but
  nothing tints it, so light-mapped scenery on them stays day-lit under a night preset. A third-party shader is the
  same. Players' own objects and avatars stay as they are.
- **Fallback, per material, for the world's own few:** a tint or a night glow sets the material's `_BaseColor` or
  `_EmissionColor` when the look changes; snow swaps in a snowed variant of the material. A world that is always
  winter swaps them at edit time ([show-the-outdoors-through-windows](../show-the-outdoors-through-windows/SKILL.md),
  the seasonal coat); one that switches keeps the variants and has the page apply the one `view().preset` calls for.
  Each is a write per object across the app's bridge, so keep it to a handful.

## Night for baked worlds

A world baked for day can't rebake for night in play. A night preset tints the bake instead:

- `_KitBakedTint` darkens and colours baked light in Coat Lit and any shader that calls `KitTintBakedLight`, lightmaps
  and light probes alike: `"#28324dff"` reads as moonlight. With it, lower the realtime sun's intensity, deepen fog
  and ambient, and raise `_KitGlow` so lamps and windows (their materials' emission) carry the scene:

  ```ts
  night: {
    sun: { intensity: 0.05 }, fog: { colour: "#0b1020" }, ambient: { colour: "#1a2238" },
    shaderColours: { _KitBakedTint: "#28324dff" }, shaderFloats: { _KitGlow: 2 }, fadeSeconds: 8,
  },
  ```

- Bake the base look, as the scene is saved; Coat Lit's bake pass sees each surface uncoated, so the bake is the
  same whatever preset the editor shows.
- URP's own Lit and the BS/Mobile shaders never read the tint, so baked scenery on them stays day-lit: switch the
  lightmapped materials to Coat Lit, packing their maps first ([Moving URP Lit materials to Coat Lit](#moving-urp-lit-materials-to-coat-lit)).
  What can't take the tint, and its fallback, is [What takes the coat](#what-takes-the-coat-and-what-cant).
- Light probes keep the bake's light, which no preset changes, and avatars and players' objects are lit by them; at
  night they stay lit as baked, apart from the realtime sun and fog. Keep night presets dusky rather than black, or
  bake the probes at the dimmer light a night needs and accept a duller day.
- No second set of lightmaps: the members the app approves include `LightmapSettings.lightmaps`, but none of them
  makes or changes a `LightmapData`, so a graph can't build the set it would switch to, and the SDK documents no
  lightmap switching ([visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md),
  Build validation). A second set would also double the lightmaps' memory
  ([reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)).

## Snowfall that follows each player

`AltspaceVRKit.Environments.PlayerSnowfall` builds it: `Build(new PlayerSnowfall.Settings { name, folder, flakes,
halfWidth, spawnHeight, stopAtRoofs })`, or `Tools/AltspaceVR-Kit/Add snowfall that follows each player`. Add the system to the
graph's Particles list, name it in the page's `particles`, and switch it on in the presets that snow.

- It rides on the SDK's Attached Object, set to attach itself at start: each page attaches its own copy to its own
  player only, so every player has snow around them and none sees anyone else's emitter, with no page code and no
  per-frame writes
  ([components/vr-interaction.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md),
  AttachedObject).
- It follows the body, not the head, so looking about doesn't swing it. Flakes are born on a square above the player
  and live in world space with a world-space fall, so they stay where they fell as the player walks and don't lean
  with them. A player who teleports sees the new spot fill over a few seconds, like snow starting.
- `stopAtRoofs` kills a flake on the first collider it meets, so none falls through a roof into a room; it costs a
  little CPU per flake. Turn it off in a world with no roofs.
- Flakes are born `spawnHeight` above the hips, 5 m unless set. Under a roof higher than that they are born indoors, below
  it. Raise `spawnHeight` over the tallest roof players walk under, so the roof catches them; the flakes live long
  enough to reach the feet from any height, but the same count spread over a taller column reads thinner at eye level.
- An interior too tall for that (a hall, a hangar) hides the snowfall for whoever stands in it. A look can't, since
  it switches the snow for the whole room, and there is no indoor flag like Weather Reach: the flakes draw with the
  SDK's particle shader, which reads no kit value, and the SDK runs no C# of the world's in the app. The page and a
  graph can:
  - A box trigger over the interior with BS Object Id and BS Collider Events, as any zone
    ([write-the-page-script](../write-the-page-script/SKILL.md), trigger zones). The page watches it with
    `watchLocalPresence(zone, (inside) => scene.SendToVisualScripting("snowfall:indoors", inside))` from
    `altspacevr-kit/sdk`, which counts body, head and feet and ignores hands.
  - A small graph on the snowfall: On BullSchript Callback Received with Return ID `snowfall:indoors` sets the
    Particle System Renderer's `enabled` to whether `Data` is `false`. Both are on the app's list
    ([building-in-unity/what-content-may-use.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md),
    Script graphs in objects).
  - Hide the renderer rather than stop the system: the look keeps its own play and stop at the fade's midpoint, and a
    player stepping back out walks into snow already falling. Each page hides only its own player's snowfall, so the
    flakes past the hall's windows go too; keep the zone to the interior.
- The look starts and stops it at the fade's midpoint, and stopping lets the flakes already out finish falling.
- Play mode attaches the snow to the local player as the app does
  ([local testing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)); what other players see
  takes local multiplayer or the app.
- The flakes draw with `BS/Mobile/Particles/Alpha Blended`
  ([shaders/particles-alpha-blended.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/particles-alpha-blended.md)),
  a small soft dot the builder makes once.

## What a look reaches, and what it costs

- Fog and the realtime sun reach everything rendered, players' own objects and avatars included, and so does each
  player's own snowfall; ambient reaches what baked probes don't light. Global shader values reach only shaders that
  read them, the world's own, so snow, wetness, tint, glow and the night tint coat the world's surfaces and never
  avatars or what players bring. The per-material fallback in
  [What takes the coat](#what-takes-the-coat-and-what-cant) covers the world's own objects whose shader can't.
- A black-and-white or faded look (film noir, an old photo) takes avatars along with the SDK's avatar saturation, not a
  kit global: `avatarSaturation` on the Scene Settings object for a world that always looks so, or the
  **Set Avatar Saturation** node with its own fade when a look switches. It changes only the screen of the player it runs
  for, so each player's own graph sets it, a late joiner's included. Avatars with their creator's own shaders are drawn
  with a built-in one meanwhile, and what players hold keeps its colours
  ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md#one-setting-the-spawn-point-the-sky)).
- On Quest the cost is mostly coated pixels and snow overdraw. Starting budgets for the Quest version, to measure
  against ([measure-performance](../measure-performance/SKILL.md),
  [build-for-each-device](../build-for-each-device/SKILL.md)):
  - Snowfall: about 300 flakes alive, 2 to 4 cm across, each held under 1 % of the view (the renderer's Max Particle
    Size, 0.01), so together they cover around 1 % of the view; a PC version can take about three times the count.
    Big soft flakes near the eye are what blows it: every layer is drawn again, in each eye.
  - The coat: give it to the scenery weather reaches and night darkens, not to every surface. Indoor materials that
    want neither stay on a cheaper shader, since Weather Reach 0 still runs the arithmetic. The noise map is the one
    extra texture read, so leave Snow Noise off where the edge can be clean.
  - Measure a preset at its heaviest, the coat full on and the flakes at their densest, from where players stand.
- A fade costs graph work every frame for its length only, more for every channel; at rest the graph does nothing.
- Tinting objects one by one from the page crosses the app's bridge per object, far too slow for a whole world; a look
  is global values and a few lights.

## Testing it

- In Play mode, call `switchTo` from the page's console and watch the fade; check the console for the graph's warning
  about a payload format it doesn't read.
- With several players ([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)): switch, join a player in
  mid-fade, switch twice quickly, fire an effect and join after it.
- In the app ([test-in-the-app](../test-in-the-app/SKILL.md)): the owner's switch (in Play mode only a picked player stands in for the owner), snowfall
  following a walking player and stopping at a roof, night over the bake from inside and out, and the frame time on
  Quest at the heaviest preset.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [multiplayer/local-testing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)
- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
- [visual-scripting/javascript.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)
- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)
- [javascript-api/scene-events.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [browser/space-browser.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/space-browser.md)
- [components/rendering.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md)
- [shaders/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md)
- [shaders/pbr.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/pbr.md)
- [shaders/particles-alpha-blended.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/particles-alpha-blended.md)
- [components/vr-interaction.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)
- [javascript-api/user-multiplayer.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/user-multiplayer.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
