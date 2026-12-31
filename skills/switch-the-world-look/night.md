# Night for baked worlds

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
  lightmapped materials to Coat Lit, packing their maps first ([Moving URP Lit materials to Coat Lit](coat.md#moving-urp-lit-materials-to-coat-lit)).
  What can't take the tint, and its fallback, is [What takes the coat](coat.md#what-takes-the-coat-and-what-cant).
- Light probes keep the bake's light, which no preset changes, and avatars and players' objects are lit by them; at
  night they stay lit as baked, apart from the realtime sun and fog. Keep night presets dusky rather than black, or
  bake the probes at the dimmer light a night needs and accept a duller day.
- No second set of lightmaps: the members the app approves include `LightmapSettings.lightmaps`, but none of them
  makes or changes a `LightmapData`, so a graph can't build the set it would switch to, and the SDK documents no
  lightmap switching ([visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md),
  Build validation). A second set would also double the lightmaps' memory
  ([reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)).
