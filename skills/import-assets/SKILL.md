---
name: import-assets
description: "Use when bringing third-party or downloaded assets into a world: where they live, what stays out of git, and import settings."
metadata:
  sdk-checked: "4.0.38"
  sdk-checked-on: "2026-12-08"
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
- Model importers: cameras and lights off. Blender exports carry cameras that hijack the player's view.
- Instantiating a model: keep the source root transform (Quaternius is cm with a 100x scale and a -90 X rotation); multiply,
  don't overwrite.
- A Blender FBX part comes in turned 270 degrees about X (Z-up to Y-up). A collider or trigger box built from world
  corners and parented to such a part takes a world rotation (`SetPositionAndRotation(center, Quaternion.identity)`), or
  its height and depth swap (a lift car's floor lands metres off to the side and riders fall down the shaft). Check a
  moving floor with downward raycasts at each stop before shipping.
- A shared texture atlas (Kenney's `colormap.png`) gets one remapped material for every model that uses it.
- A pack shader that animates through a UV channel (Synty's blinking lights scroll a chase along UV2, TEXCOORD2) needs
  that channel in the mesh: check `Mesh.GetVertexAttributes`. When the model imports fewer UV sets than the shader reads,
  every vertex samples the same point and the whole object pulses as one block, which looks like a lighting fault at any
  frozen moment. Give the object its own mesh copy in the world's folder with the data in the channel the shader reads,
  keep it out of batching and the bake, and check the shader graph's UV inputs before blaming lighting.
- **Audio:** a replacement sound keeps the source, envelope and timing it replaces; only the clip changes. Trim leading
  silence, crossfade the last second into the first for a loop, and encode Ogg Vorbis, not MP3, whose encoder padding
  leaves a gap at every repeat. Set its level by what reaches the listener, not by the old clip: integrated loudness (ffmpeg
  `ebur128`) plus the source volume, its envelope peak and the rolloff at the listener's distance, compared with the
  world's other sounds. Matching the old clip copies its mistakes; a distant flyby at -36 LUFS under a 0.4 envelope 72 m
  away is inaudible. A 3D source plays mono: when a recording's channels hold different sounds (low correlation), sum them
  rather than average, or the downmix loses several dB. Any clip over 10 s, a one-shot as much as a loop, imports Vorbis Compressed In Memory: the Builder flags PCM or Decompress On Load otherwise.
- A voice that must reach everyone yet come from one place (a boss in a cave) is a 3D source whose no-falloff distance
  (linear rolloff's min distance) spans the whole play area: full volume everywhere, panned from where it stands.
  Distance and a cave go into the file: cut the boom (measured on SDK 4.0.37) (high-pass about 110 Hz, a few dB off around 180 Hz), add a smooth
  tail (ffmpeg `afir` with a dark, exponentially fading pink-noise impulse after a ~45 ms gap, at about a third of the
  dry level) and soften the top. Discrete echoes (`aecho`) read as a pipe or a sewer. The tail lengthens the clip, so
  check it against the 10 s compression rule afterwards.
- A generated voice line can stop while its own reverb is still sounding, which sounds like a word cut short. Extend only
  the end: a tail convolved from the last moment, matched to the level at the cut and fading to silence, the voice's
  samples untouched (the sound script does it for every voice take). Reverb over the whole clip muffles the voice.
- A texture that carries text (signs, labels, screens read at a slant) gets anisotropic filtering 8: at 1 the mip chain
  blurs the letters as soon as the face is seen at an angle. Its material is matte (smoothness 0), since a glossy face
  washes out with glare at grazing angles, and a little emission keeps it legible in a dark room.
- What a pack's asset looks like is what it is: before "fixing" a plain-looking surface, compare against the original mesh
  and check whether the detail lives in the normal map only (then it shows only where light varies).

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
