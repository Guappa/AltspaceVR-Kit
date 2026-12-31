# Looks that hold at Safe

At Safe the app draws a custom shader's material with the built-in shader picked in the Builder
([shaders for Safe](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/shaders.md)), so an item that looks right to its owner can
turn white, faint or seamed for others. Render the converted copy in the editor, in bright and dim light, before
uploading, then look at it at Safe in the app.

- Pick the replacement for what the look depends on. A metal or mirror finish needs PBR, the only built-in shader with
  reflections: under Standard Lit a fully metallic, fully smooth ball came out plain white. PBR reflects the nearest
  probe on Quest but only the scene's default reflection on PC, which a world can keep on the player's room
  ([light-a-world](../light-a-world/SKILL.md), Reflection probes; [shader lighting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md#lighting)), and a
  Reflection Probe or mirror on the item is Full Trust only
  ([what content may use](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md)), so an item for
  checking a world's probes shows them on PC only at Balanced and up.
- Glass, bubbles and other effects a shader works out by itself survive as a painted picture:
  [MatCap Lit](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/matcap-lit.md) with the rim, rings and highlights drawn into the
  matcap (black adds nothing, so black stays clear). It needs no second prefab: declare `_Matcap`, `_MatcapColor`,
  `_MatcapBorder` and `_BaseColor` in the custom shader too, fill them in on its material, and the conversion carries
  them over by name (measured on SDK 4.0.47, in editor renders). The SDK's list of
  [what carries over](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md#what-carries-over) doesn't promise it, so check again
  after an SDK update. A matcap follows the viewer, not the room, and dims in a dark one.
- Declare a white `_BaseMap` in a custom shader that has other textures. Without one the app takes the first colour
  texture it finds as the main one: an orb whose only such texture was a camera's picture, black until the camera draws,
  turned almost invisible.
- A see-through ball drawn with both faces in one pass shows curved seams, as the mesh's triangle order lets far faces
  paint over near ones. The custom shader draws back faces in a first pass and front faces in a second. The built-in
  shaders have one pass, so the Safe copy draws front faces only, which leaves nothing to see from inside. The render
  face carries over from `_Cull`, so a custom shader that keeps its own two-sided setting names it something else
  (`_Sides`). Unity's own sphere also shows its facets there; a smoother sphere mesh fixes the outline at every level.
- A metallic see-through shader has nothing to reflect in a world without reflection probes and draws as a dark disc on
  PC. Give it a fallback (a soft made-up sky scaled by the ambient light, a rim), switched for the whole object rather
  than per pixel: sample the reflection in six directions at full roughness and use the fallback only when all six are
  nearly black. Judged per pixel, the fallback washed over the real reflections of a dark club (seen in the app).
