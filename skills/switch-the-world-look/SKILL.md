---
name: switch-the-world-look
description: "Use when a world changes its whole look in play: named presets (day, night, winter, a party), a season and weather changer other systems subscribe to, season or weather changed events with current state for late joiners, one-shot effects (fireworks, confetti), who may switch (owner, named players, owner grants, schedules by time or date), the environment graph fading fog, ambient, sun, global shader values, sky and particles, the shader coat (snow on upward faces, wet, tint, glow), night for a baked world by tinting its baked light, and snowfall that follows each player. Also what a look can't reach (players' own objects and avatars) and its Quest budgets."
metadata:
  category: "lighting"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Switch the world look

## Files beside this one

Before you plan or build, open each file whose line matches the task.

- [seasons-and-weather.md](seasons-and-weather.md): open it when other parts of the world react to the season, the weather or the look.
- [environment-graph.md](environment-graph.md): open it when building or fixing the graph that fades fog, ambient light, the sun, skies and particles.
- [coat.md](coat.md): open it when surfaces get snow, turn wet, tint or glow, with the kit's shader or one of your own.
- [night.md](night.md): open it when a world baked for day also shows night.
- [snowfall.md](snowfall.md): open it when snow falls round each player, and must stay out of rooms.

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
  colours do in [light-a-world](../light-a-world/page-tinted-light.md), Light the page recolours.
- A preset may only change channels the base names; the page refuses options a graph couldn't show and names every
  problem at once.
- Keep fog on in every look and change only its colour and distances: a scene saved with fog off strips the fog
  variants from its shaders ([build-a-landscape](../build-a-landscape/SKILL.md)), so no graph can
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
  joining, as it stands), as in [write-the-page-script](../write-the-page-script/shared-time.md), Shared time.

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

## What a look reaches, and what it costs

- Fog and the realtime sun reach everything rendered, players' own objects and avatars included, and so does each
  player's own snowfall; ambient reaches what baked probes don't light. Global shader values reach only shaders that
  read them, the world's own, so snow, wetness, tint, glow and the night tint coat the world's surfaces and never
  avatars or what players bring. The per-material fallback in
  [What takes the coat](coat.md#what-takes-the-coat-and-what-cant) covers the world's own objects whose shader can't.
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
