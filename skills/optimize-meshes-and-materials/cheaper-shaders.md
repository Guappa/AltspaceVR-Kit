# Cheaper shaders

- These are URP's shaders, for a world's static, light-mapped scenery; what moves takes the SDK's BS/Mobile set
  ([build-for-each-device](../build-for-each-device/SKILL.md), Shaders).
- Specular highlights respond only to realtime lights, and a normal map shows only where
  [light-a-world](../light-a-world/SKILL.md) says (directional mode).
- Matte opaque materials (smoothness at most 0.35 and metallic at most 0.15 (measured on SDK 4.0.37)) move from URP Lit to Simple Lit with
  specular off. Measure from the maps, not the sliders: smoothness is the metallic map's alpha times the slider, and an
  average hides metal regions, so a material with over 1 % metal texels or 5 % glossy texels stays Lit (a lamp whose pole
  shares a texture sheet with its shade turned cream when converted).
- Strip keywords the new shader doesn't declare; packs carry HDRP and other pipelines' keywords. Follow the variant
  rule in [SKILL.md](SKILL.md) (Draw calls: the URP order) when converting a material family.
- In Simple Lit `_SpecularHighlights` 1 means no specular (the enum is SpecularTextureAndColor = 0, NoSpecular = 1).
  Its keywords follow its properties: URP derives them again on import, so set the properties and call the editor's
  `SimpleLitShader.ValidateMaterial` (by reflection from `execute_code`) rather than enabling keywords by hand.
  Switching specular off also sets `_SpecColor` black and `_Smoothness` 0: a material made from code keeps
  `_SPECULAR_COLOR` and its mid-grey `_SpecColor` until it is validated, and sunlit faces wash out pale. Check a sunlit
  face against its palette colour after the change.
- A see-through copy of the palette material (a glow, a halo) inherits the palette's emission map, and URP switches
  `_EMISSION` back on from it, which adds the full colour whatever the alpha: the halo reads as a solid ball. Clear
  `_EmissionMap` and `_EmissionColor` along with the keyword.
- Shine that differs across one textured material (brass and steel on a wooden stock) goes in Simple Lit's specular map
  (RGB the highlight's colour, alpha its smoothness), one texture more and no extra draw. Simple Lit sharpens a highlight
  to 2^(10 × alpha + 1), so metal reads as a sheen at about 0.5 and as a pinpoint at 0.7.
- A world drawn from one shared palette or atlas material starts on Simple Lit with specular off. A black face meant to
  read as depth (a cave mouth, a dark doorway) only stays black without specular and environment reflections; on Lit it
  shows a faint sky sheen.
- Alpha clip only where the texture has holes: count texels under the cutoff. A clip at cutoff 0 cuts nothing and still
  costs. Blended glass and frost need blending; a rug lying on the floor gains little from clip and loses its soft edge.
- Foliage follows the world's style ([build-a-landscape](../build-a-landscape/SKILL.md), Pick the style first). Opaque
  modelled silhouettes (a solid canopy, a few triangles per tuft) suit low-poly and cost least: alpha clip turns off
  optimisations the GPU makes for opaque surfaces
  ([transparencies](https://learn.unity.com/tutorial/transparencies-3263)) and dense cards stack it many layers deep;
  leaf cards with clip suit a style or a silhouette that needs holes (a leafy tree, a fern, a hedge seen up close).
  Measure the two on a Quest from the same viewpoint ([measure-performance](../measure-performance/SKILL.md)) before
  making cards a world's default.
- Leave reflection-probe blending and box projection on (the app has them on).
- Scenery that only ever shows baked light (far cliffs, a skyline) can use Baked Lit, the cheapest lit shader, but no
  realtime light or shadow lands on it, and a second shader costs every draw that switches to it. Worth it only for
  heavy, far-off draws; ground that enemy and tower shadows fall on stays Simple Lit.
- Nothing may depend on the depth or opaque texture (soft particles, Shader Graph Scene Color or Scene Depth, refraction,
  depth-fade water): either it breaks on Quest or it pushes the host off its fast on-tile path.
- Normal maps read flat in stereo: model a bevel you can see, and drop the normal map wherever it wouldn't show anyway.
- A mesh carries only the vertex channels its shader reads
  ([Meta's guidance](https://developers.meta.com/horizon/documentation/unity/unity-perf/)): tangents off (the model
  importer's Tangents set to None) where its material has no normal map, and no stray extra UV sets or vertex colours a
  pack or an exporter left in. A lightmapped mesh keeps its second UV set, a swaying mesh the channel its sway reads
  ([build-a-landscape](../build-a-landscape/SKILL.md)), and a shader that animates through a channel
  keeps that one ([import-assets](../import-assets/SKILL.md)).
- No geometry or tessellation shaders: on Quest's tiled GPU a geometry shader stops the binning step and forces a slower
  mode
  ([PC rendering techniques to avoid](https://developers.meta.com/horizon/blog/pc-rendering-techniques-to-avoid-when-developing-for-mobile-vr/));
  build the vertices at edit time instead. No full-screen effects either (bloom, a grading pass): a glow is an additive
  sprite or card with a soft blob texture, as Meta suggests, and a grade goes into the material colours.
- The stock URP shaders ignore vertex colours; baking light or AO into vertex colours needs a custom shader. (The SDK's AOBaking component bakes AO into vertex colours on each player's device at load; a palette shade costs nothing.) In a palette
  world a darker shade on a crevice face does the same for free.
- Depth inside a thin glowing object (bubbles in a tube) is traced per pixel against a fixed handful of procedural
  spheres (a bubble-water shader: at most 8 rows of 2 (measured on SDK 4.0.37)), which stays cheap because the object covers few pixels.
  Bubbles painted on the surface read as dots stuck to the glass.
- Light glowing through many soft pieces at once (a cotton ceiling with lights in it) is one world-space overlay mesh
  per colour, built from every piece's triangles that colour reaches past a cutoff and carrying its falloff in vertex
  colours: submissions then grow with colours instead of pieces times colours (a cotton-glow overlay builder).
  Material passes still count as described in Fewer renderers; check the resulting overdraw on the headset.
- Per-pixel randomness that must agree across pixels (which bubble a cell holds) gets identical inputs everywhere: pass
  a per-object seed `nointerpolation` (interpolating even a constant drifts its last bits), hash integers rather than
  floats (a float hash blows those bits up into a different answer per pixel), and never mark an empty slot with a zero
  size, because rounding lets near misses through as hits. Take `fwidth` and other derivatives before any branch or
  early return: a 2x2 pixel block that splits on the branch reads them as garbage, which shows as speckle.
- When to fake a mirror and when to use the SDK's: [build-for-each-device](../build-for-each-device/SKILL.md).
- **No loops over scene data in a shader.** Anything that depends only on where a point sits (distance to a road, a path,
  a shore) is baked once into a world-space map and read with one sample. A snow shader that walked every road and
  footway segment per vertex and pixel more than halved a headset's frame rate while a PC ran unchanged; a non-readable RGHalf
  distance map with 10 cm texels, built from the path segments, brought it back with pixel-identical snow (measured on SDK 4.0.37).
- A value sampled per vertex is blended across the triangle, so a distance there keeps its sign: a ground triangle
  spanning a road reads +0.9 and -0.9 at its corners, and only the signed blend crosses the rut lines. Drop the sign where
  paths branch (footways meeting at a square): each segment's side disagrees there, and a blend across the flip passes
  through zero.
- A cost that grows with resolution (headsets worst, PC VR Link down, the desktop window fine) is per-vertex or per-pixel
  work. Editor timing measures the CPU preparing draws and can't see it; decide with an A/B build on the headset or OVR
  Metrics.
