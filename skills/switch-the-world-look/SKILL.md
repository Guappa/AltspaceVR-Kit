---
name: switch-the-world-look
description: "Use when a world changes its whole look in play: named presets (day, night, winter, a party) the room fades between, one-shot effects for an event (fireworks, lanterns), who may switch (the owner, named players, players the owner grants, a schedule by time of day or date), and the stock environment graph that fades fog, ambient, sun, global shader values, the sky and particles. Also what a look can't reach (players' own objects and avatars) and what it costs on Quest."
metadata:
  category: "lighting"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-11"
---

# Switch the world look

A look is data the page holds; one record in space state says which look the room shows and since when; the scene's
environment graph fades between them. The page decides when, the graph carries the fade, and nothing runs per frame
once a fade ends. Lighting the world itself (bakes, probes, the lights a look adjusts) is
[light-a-world](../light-a-world/SKILL.md); the sky, fog and far scenery a look starts from are
[build-a-low-poly-landscape](../build-a-low-poly-landscape/SKILL.md) and
[show-the-outdoors-through-windows](../show-the-outdoors-through-windows/SKILL.md).

## Presets as data

`wireEnvironment` in `altspacevr-kit/features` takes a `base` look naming every channel the world changes, at the value
the scene is saved with, and presets that override some of them:

```ts
import { wireEnvironment } from "altspacevr-kit/features";

const look = await wireEnvironment(scene, store, room, {
  path: "plaza.look", tag: "plaza-look", graph: "environment",
  skies: ["clear", "stars"], particles: ["snowfall"], effects: ["fireworks", "lanterns"],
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
  variants from its shaders ([build-a-low-poly-landscape](../build-a-low-poly-landscape/SKILL.md)), so no graph can
  bring it back.
- Use one fog mode across presets: density drives exponential fog, start and end drive linear fog
  ([Unity's fog settings](https://docs.unity3d.com/Manual/lighting-window.html)).
- Name skies, particle systems and effects in the order the graph's lists hold them.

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
logs every request it turns down. SDK Play mode never reports an owner, so test the owner's controls in the published
world.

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
  rotation change only realtime light and shadows. A preset doesn't swap lightmaps: bake for the base look and let
  fog, ambient, sun and shader values carry the rest.

## What a look reaches, and what it costs

- Fog, ambient and the sun reach everything rendered, players' own objects and avatars included; so does snowfall from
  the world's particle systems. Global shader values reach only shaders that read them, the world's own, so frost or
  wetness coats the world's surfaces and never what players bring.
- On Quest the cost is mostly pixels: a coat that adds shader work to every covered surface, and particle overdraw
  (big soft flakes filling the view). Measure a preset at its heaviest, the coat full on and the particles at their
  densest, from where players stand ([measure-performance](../measure-performance/SKILL.md),
  [build-for-each-device](../build-for-each-device/SKILL.md)).
- A fade costs graph work every frame for its length only, more for every channel; at rest the graph does nothing.
- Tinting objects one by one from the page crosses the app's bridge per object, far too slow for a whole world; a look
  is global values and a few lights.

## Testing it

- In Play mode, call `switchTo` from the page's console and watch the fade; check the console for the graph's warning
  about a payload format it doesn't read.
- With several players ([test-multiplayer-locally](../test-multiplayer-locally/SKILL.md)): switch, join a player in
  mid-fade, switch twice quickly, fire an effect and join after it.
- In the app ([test-in-the-app](../test-in-the-app/SKILL.md)): the owner's switch (Play mode has no owner), the frame
  time on Quest at the heaviest preset.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)
- [javascript-api/scene-events.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md)
- [multiplayer/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)
- [browser/space-browser.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/space-browser.md)
