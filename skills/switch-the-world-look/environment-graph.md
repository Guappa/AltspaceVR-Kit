# The environment graph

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
  ([Night for baked worlds](night.md)).
