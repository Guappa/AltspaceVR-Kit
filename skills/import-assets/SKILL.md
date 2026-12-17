---
name: import-assets
description: "Use when bringing third-party or downloaded models, textures and packs into a world: where they live, what stays out of git, and import settings. Sound files are in make-sounds. Asked as: an asset pack the creator downloaded, where bought models go."
metadata:
  category: "models"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Import assets

## Assets

- Bought and downloaded assets stay in the world that uses them. A creator who keeps a personal library of reusable
  models puts only what they made themselves there: downloaded packs aren't theirs to share.
- Raw downloads live in the world's `downloads/` (git-ignored); only what a world uses is extracted into its
  `Assets/ThirdParty/<Pack>/` (or the pack's own root). Extract `.unitypackage` files selectively and leave out runtime C#
  scripts (the app doesn't run them) and extra scenes.
- **Third-party binaries are git-ignored, their `.meta` files and materials are tracked**, so asset IDs, importer settings
  and material edits survive. Each world's restore list (pack, source, path) is in its own
  AGENTS.md.
- Packs that unpack to their own root move into `ThirdParty` with `AssetDatabase.MoveAsset` so the GUIDs stay. After
  import: convert Built-in materials to URP, cap textures at 1024 (Android max 2048, compressed). Some packs ship textures
  with compression set to Uncompressed, which Android inherits: set Compressed with an Android ASTC 6x6 override, and
  run the Builder's checklist after adding any pack.
- Check a model's real triangle count after import; catalogue figures can be wrong. Asset Store furniture is often not at
  real scale (the Furniture Mega Pack is about 2.3x).
- **Poly Haven** (CC0, 1K): glTF models get a plain URP material (`<name>_Plain`: base map, normal map, smoothness about 0.3);
  glTFast's own shader reads the glTF roughness and renders glossy in the app. Lightmapped models need a second UV set
  (`generateSecondaryUVSet` on the glTF importer, Generate Lightmap UVs on FBX).
- Let Unity write a new model's `.meta`. One written by hand (or by an agent without the editor) carries legacy import
  settings (material location legacy, texture search on) that ignore the Palette remap, so the model imports white with
  its own material. To mend one, copy a working model's importer onto it with `EditorUtility.CopySerialized` and
  reimport; that renumbers the meshes inside the file, so rerun every hook-up that references them.
- Model importers: cameras and lights off. Blender exports carry cameras that hijack the player's view.
- Instantiating a model: keep the source root transform (Quaternius is cm with a 100x scale and a -90 X rotation); multiply,
  don't overwrite.
- A Blender FBX's axes: [use-the-blender-pipeline](../use-the-blender-pipeline/SKILL.md), Exporting to Unity.
- A shared texture atlas (Kenney's `colormap.png`) gets one remapped material for every model that uses it.
- A pack shader that animates through a UV channel (Synty's blinking lights scroll a chase along UV2, TEXCOORD2) needs
  that channel in the mesh: check `Mesh.GetVertexAttributes`. When the model imports fewer UV sets than the shader reads,
  every vertex samples the same point and the whole object pulses as one block, which looks like a lighting fault at any
  frozen moment. Give the object its own mesh copy in the world's folder with the data in the channel the shader reads,
  keep it out of the bake, and check the shader graph's UV inputs before blaming lighting.
  Decide its batching path with [Draw calls: the URP order](../optimize-meshes-and-materials/SKILL.md#draw-calls-the-urp-order);
  UV animation alone is not a reason to rule batching out.
- A texture that carries text (signs, labels, screens read at a slant) gets anisotropic filtering 8: at 1 the mip chain
  blurs the letters as soon as the face is seen at an angle. Its material is matte (smoothness 0), since a glossy face
  washes out with glare at grazing angles, and a little emission keeps it legible in a dark room.
- What a pack's asset looks like is what it is: before "fixing" a plain-looking surface, compare against the original mesh
  and check whether the detail lives in the normal map only (then it shows only where light varies).

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
