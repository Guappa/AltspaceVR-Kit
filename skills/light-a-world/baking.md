# Bakery settings and baking

## Settings live in code

- The world keeps its bake settings in an editor script of its own (a settings guard), which restores them after every script
  reload (Bakery's window otherwise writes its defaults over them), on opening the scene and before every bake. Change them
  there, not in the window.
- The app has no Bakery scripts or shaders ([Bakery manual](https://geom.io/bakery/wiki/index.php?title=Manual)), so: Project Settings > Bakery > **Use LightingDataAsset map/renderer link** stays
  on (Unity's LightingDataAsset carries the maps); directional mode only None / Baked Normal Maps / Dominant Direction (RNM, SH/MonoSH and Bakery Volumes need Bakery shaders, and the LightingDataAsset link doesn't work with RNM or SH); light probes L2.
- The kit's worlds bake with directional mode None, the cheapest of those. A normal map on a lightmapped surface then
  shows only where something other than the lightmap lights it: reflection probes, light probes on a probe-lit object,
  and realtime lights (a spill light on a curtain). Keep a normal map where those reach the surface and drop it on
  matte baked scenery, modelling a bevel you can see instead
  ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md)).
- **Always render reflection probes** stays on: each bake makes a new LightingDataAsset and only Bakery's probe render puts
  the reflection cubemaps back into it. The scene's default reflection is set
  by the kit's tool ([SKILL.md](SKILL.md), Reflection probes), run after the bake.
- On a new PC ([Bakery manual](https://geom.io/bakery/wiki/index.php?title=Manual)) run Bakery > Utilities > Detect optimal settings once and pick "Set recommended as default": the legacy CUDA
  and OptiX 6 bakers fail on current GPUs. RTX mode is required on RTX 30-series and newer GPUs and is bake-time only; the baked maps work for every player.
- The detected hardware flags live per project in `Assets/Bakery/ftGlobalStorage.asset`, so a new world starts with
  defaults that claim every baker runs and picks one that crashes ("Failed to load OptiX library"). Run the detection in
  the new project, or copy the `runs*` and `foundCompatibleSetup` values from a world that bakes.
- "<program> launch failed" (`ftraceRTX9 launch failed`) and nothing baked has two causes. Bakery launches its programs
  with their output going to `.ftracelog.txt` and `.denoiserlog.txt` in `Assets/Editor/x64/Bakery`, and an install
  without them (extracted from the package rather than imported) fails every launch: create the two empty files. An
  editor launched from an agent's shell inherits the shell's process job and fails every launch too: the creator
  restarts Unity from Hub or a shortcut ([drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md)). Either way the bake
  still changes the scene's atlas layout without writing a single lightmap (below).
- **Supersampling**: render at twice the kept density and let Bakery scale the colour maps down on import ("Scale per map
  type"). Bakery's divisor is `2^(int)((1 - value) * 6)`; float rounding can land one power short (2/3 gives a half, not a
  quarter), so the guard adds half a step. The atlas padding counts rendered texels, so it grows with the supersampling.

## Baking from code

`EditorWindow.GetWindow<ftRenderLightmap>()`, `LoadRenderSettings()`, `RenderButton(false)`, then wait (in a background
shell loop, not on Unity's thread) until `<Scene>_LM0_final.hdr` is newer than a marker file, `Assets/Bakery/_tempScene.unity`
is gone and, where the scene has reflection probes, a `ReflectionProbe-*.exr` is newer too (a scene without them never writes
one, so a loop waiting for it never ends); a bake takes a couple of minutes. Scene objects can't be found while a bake runs, and a
script recompile mid-bake can kill it: don't refresh Unity until it finishes. The probe pass saves `_tempScene.unity`, which
the Builder counts as a second scene; the guard deletes it when the bake finishes. Bake once per batch of changes, once
the creator agrees (or `askBeforeBake` is off), not per request.

A bake whose programs fail still repacks the atlases and links renderers to maps that were never written: the scene then
renders stale maps on the wrong objects and an unwritten atlas as a null entry, which reads as flat bright colour. A bake
counts as done only when the console has no "launch failed", every `<Scene>_LM*_final.hdr` is newer than the bake's
start, and every `LightmapSettings.lightmaps` entry has a colour map. A watcher that never fired means the bake failed, not
that it was slow.

The bake is the last scene change before the stamp; run only the hook-up whose input changed, before the bake, never
all of them out of habit. A hook-up run after it rebuilds renderers the bake stored in
`ftLightmapsStorage.bakedRenderers`; their slots go empty and the app draws them with no lightmap, lit by ambient alone:
bright and shadowless, while every map file still looks right. Comparing map files or probes never shows it; count the
empty slots. The stamp step refuses a scene with any (an editor check such as `BakeIntegrity.CheckIntact` in the stamp step), and a CI
test reads the committed scene for the same (for example `page/test/sceneBake.test.ts`).
