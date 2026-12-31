# Textures, mesh memory and the Builder's budget

## Textures and memory

- ASTC, starting at 6x6 (3.56 bits a pixel; 4x4 is 8, 8x8 is 2) and bigger blocks for small or far textures; 1024 px is plenty for most world textures (measured on SDK 4.0.37); the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page gives the texture limits the Builder warns about. Crunch only shrinks the download, not memory.
- Scene report check for oversized Quest textures: [test-in-play-mode](../test-in-play-mode/SKILL.md).
- We recommend 4x4 or 5x5 blocks for normal maps and textures that carry text, because block artefacts show most in fine
  detail and surface direction, and 6x6 for the rest (Unity calls 5x5 or 6x6 a good starting point,
  [texture compression](https://learn.unity.com/tutorial/texture-size-color-space-and-compression-6266)). Set it in an
  Android override beside the PC settings, so Windows keeps its own format; alternative: one block size everywhere,
  checked up close on a Quest.
- Read/Write stays off on textures: Unity then keeps a second copy of the texture's data for scripts
  ([texture import settings](https://docs.unity3d.com/2022.3/Documentation/Manual/texture-type-default.html)), and
  nothing in a world reads a texture's pixels at runtime. Model files are the exception (below).
- One texel density for the whole project (texels per metre, picked once from how close players stand to the busiest
  surfaces) keeps neighbouring surfaces equally sharp. Check it with a checker texture swapped onto every material for
  one pass: a surface whose squares read bigger or smaller than its neighbours' gets its UV scale or its texture size
  changed. Generated meshes carry metre-based UVs for this ([generate-geometry](../generate-geometry/SKILL.md)).
- Mipmaps on (a third more memory, much less bandwidth) except for textures always seen at one fixed distance; filtering
  trilinear, or bilinear with low anisotropy only on large ground surfaces.
- A point-filtered palette texture (one cell per colour) can't carry gradients: smooth ramps need bilinear filtering and
  padded strips, so a gradient gets its own small texture.
- Lightmap encoding stays Normal: on Android with ASTC every encoding costs the same bits, and Low Quality clips anything
  brighter than 2.
- Meta closes an app past a memory limit per headset, avatars and the app included
  ([Meta's memory guidance](https://developers.meta.com/horizon/documentation/unity/po-memory-ram/)).

## The Builder's budget warning and mesh memory

- The checklist's "heavy for Quest" triangle count isn't what draws: it opens every model file the scene depends on and
  adds up every mesh inside it, used or not, plus merged meshes and the switched-off originals they replace. What draws is
  far less, so measure what a camera draws before cutting anything.
- Model files that carry big unused meshes (a pack's extra variants, a bed's unused headboard): copy the meshes the scene
  uses into standalone assets under `Assets/<World>/Meshes/Extracted` (exact copies, lightmap UVs included, so the lighting
  stays valid) and point the scene at them; `extracted_map.txt` records each copy's source. That clears the warning with no
  visible change.
- Read/Write: the Builder turns it on for every model file the scene uses. The Basis SDK's metadata step
  (`BasisBundleBuild.EnsureReadWriteEnabled`, run on each build to count triangles) reimports any model with it off, so
  commit model metas with it on; turning it off only gets undone at the next build. Mesh assets (merged, extracted,
  Lite) aren't model files, so they keep the setting they're saved with: the merge tool marks merged meshes non-readable,
  and they ship without a CPU copy. The Builder's Mesh memory warning lists both kinds and offers to turn Read/Write
  off: take that for mesh assets nothing reads at runtime, and copy the big model-file meshes out as above first, since
  the next build turns theirs back on.
- Prove an optimization changed nothing with a visual baseline
  ([find-visual-glitches](../find-visual-glitches/SKILL.md), Visual baselines).
