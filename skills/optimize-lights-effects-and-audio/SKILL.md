---
name: optimize-lights-effects-and-audio
description: "Use when a world adds realtime lights, a large outdoor view, many animated enemies, particles or audio, and must still hold frame rate on Quest."
metadata:
  sdk-checked: "4.0.38"
  sdk-checked-on: "2026-12-08"
---

# Optimize lights, effects and audio

## Realtime lights

A realtime light without shadows lights every object whose bounds touch its range, through walls and floors, and each of
those objects pays for it per pixel. Merging props cuts how many objects a light touches. A ceiling light in a corridor
(a flickering one) is a spot aimed straight down whose cone meets the floor inside the corridor's walls, so it never
lights the rooms behind them.

A Baked light only stops drawing once a bake has marked it baked. A rebuild that recreates the lights leaves every one of
them drawn live, in the editor (a slow, doubly lit Scene view) and in any build made before the next bake, so a rebuild
that touched lights is baked before it ships.

Only the main directional light casts realtime shadows on Quest, so a light's shadows come from where it sits and what its
cone covers. A fire in a recessed firebox is three lights under the object the fire switch turns off (`FireOn`):
- `FireLight`, the room: a spot at flame height deep in the firebox, its cone spanning the opening: the upper edge through
  the lintel's lower front edge, the lower edge a little past the hearth lip, with a wide falloff (92 degrees outer, 56
  inner) so the floor at the hearth's foot fades into a soft shadow instead of a hard cut, as under a real fire's tall
  flames. A cone whose lower edge only grazes the lip leaves the floor in front on its faded rim and the hearth top outside
  it: both stay dark. The floor and walls beside the fireplace stay dark, the room in front is lit.
- `HearthLight`: a spot pointing straight down just in front of the opening, 0.75 m range, for the hearth top. The range
  ends before the floor below the lip. A point light in front of the lintel instead lit the stone above the opening
  brighter than the fire itself.
- `FireboxGlow`: a strong point light at flame height among the logs (around 9 on its own flicker clip) for the firebox walls.
  A near-black soot material (base colour 0.05) barely responds; 0.09 reads as stone. Without shadows it also lights the
  chimney's outer faces through 0.6 m of stone, so its range (0.85 m) stops short of them, the wall logs and the floor.
- Quest lights a few additional lights per object (the SDK's [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page gives the number), and the hall floor is one mesh several candles also touch: give the
  short fire lights ranges that stop above the floor, so they don't take the floor's slots from `FireLight`.

What doesn't work: one point light at the opening lights the walls behind the fireplace's plane and the floor under the hearth lip;
a wide spot at the opening darkens the firebox; a shadow decal on the floor has straight edges that read as a painted
rectangle, since it can't follow the light. Flicker clips override the inspector intensity in the app but not in the
editor: keep the inspector value at the clip's mean, or every editor render shows a different fire than the app. Find which
light reaches a spot by switching them off one at a time and measuring the region against a fire-off shot; judge every change
by region brightness and by looking at the game view, not the Scene view (its 1 m grid sits at floor height). GameObject
layers can't be used to limit lights (the client owns them for physics); rendering layers work in the app but add shader
variants.

A room lit mostly by realtime lights in many colours (a lounge of colour-changing lamps) splits its floor, walls and ceiling into pieces
small enough that no lit piece's bounds is reached by more than four of them, and a scene test counts it per lit
renderer (a light reaches a renderer when the distance from its position to the bounds is under its range; unlit glow
shaders take no light slot and are skipped). On Windows, Forward+ has no per-object limit and Forward allows 8 (Quest 4), so test the four-light split on Quest;
Forward+ also makes editor camera captures render black with a render-graph error.

## Outdoors: sky, distance and shadows

- A world sets its own clipping planes with the SDK's Scene Settings in the scene (`clippingPlane`), the far plane at the
  farthest anything stands from where a player can be. The SDK's default far plane is 1,500 m; a far plane set too short slices distant scenery flat, and it pops as a player turns their head (a flat cut shows more at the edges of the view than ahead). Clipping popping out of view as the head turns is the far plane, never
  occlusion, which depends only on where the player stands.
- Never leave Unity's default procedural skybox in a scene; Meta and Unity both name it expensive on standalone headsets.
  Use a cubemap skybox or a sky dome of about a hundred vertices with an unlit material drawn after the opaques.
- URP's built-in fog is worked out inside each shader, with no extra pass, and linear fog is the cheapest mode; Meta's
  "avoid fog" means the old full-screen effect. Match the fog colour to the sky's horizon so the far ground melts into it,
  and keep a sky dome on a shader without fog, or it fogs to a flat colour. Scene fog off strips the fog variants.
- Ground mist is a few thin see-through layers following the ground, ankle to waist, each broken into wisps by one
  tiling noise texture sampled at two sizes drifting apart. Flat vertex-alpha sheets read as frosted glass or snow, and
  thick low layers swallow the headstones. Thin the layers round the viewer and let them gather with distance; the
  depth comes from that and the scene fog. Volumetric fog assets raymarch from a runtime script or renderer feature,
  which the app never runs.
- Fog that fills the air (not only the ground) is thick scene fog plus soft cloud cards hanging at every height, the one
  exception to opaque-only effects: every card in one mesh (one draw), turned to the viewer in the vertex shader (no
  script, no BS Billboard), and dissolved within a few metres so a player walks into clear air and the cards nearest
  the eye, the ones that fill the screen, never draw. Measure the frame on a Quest before adding more cards.
- Far scenery is a few big merged faces (mesas, a ridge strip). Billboards that turn to face the viewer warp with head
  movement in VR; a fixed card or a merged cluster, kept far, is the cheap stand-in. Avoid long, thin or sparse merged
  bounds, which never cull.
- A LOD Group whose last level is Culled is a per-object distance cull with no script (camera cull distances are set from
  C# on the player's camera, which we don't own). Use hard switches at distances that hide the pop: cross-fade draws both
  levels and its dithering is alpha clip.
- Outdoors, occlusion culling costs CPU and pays only against overdraw: mark only big solid shapes (cliffs, walls,
  buildings) Occluder Static.
- Every renderer casting shadows within the realtime shadow distance draws a second time into the shadow map. Only things
  that move or change cast realtime shadows; turn Cast Shadows off on the rest once the bake has their shadows (check
  Bakery still bakes a caster's shadow before relying on that).
- A blob shadow is a mesh quad with a soft dark texture, not a URP decal projector: the app has no decals on Quest, and on Windows they need a renderer feature the host controls.

## Enemies, animation and particles

- Every pre-placed object is paid at load, switched off or not: Meta measured scene activation on Quest 2 growing
  linearly with the GameObject count, inactive empties costing as much as active objects, particle systems more than
  mesh renderers, and fewer roots activating faster
  ([Avoiding hitches when loading scenes](https://developers.meta.com/horizon/blog/avoiding-hitches-when-loading-scenes-in-unity/)).
  Size pools to the staged worst case, not past it, and keep one copy of a model per pooled body.
- Moving things get no colliders; a script works out their hits by distance (see Colliders above).
- Skinned enemies: Skinned Mesh Renderer Quality 2 Bones, Update When Offscreen off, and the Legacy Animation component's
  Culling Type Based On Renderers so nobody animates what no one sees (a clip that moves the root then freezes off-screen,
  and a clip on an object with no renderer, a light's flicker, may never play under that setting).
- A lone character with finger or thumb bones takes 4 Bones: its hand vertices blend forearm, hand, fingers and thumb,
  and 2 Bones caves the hand in. Blender's renders use every weight, so they hide this; judge a posed hand in Unity.
- For an Animator, `CullUpdateTransforms` skips off-screen bone transforms, retargeting and IK while the controller
  continues to advance; it is not zero total Animator cost. `CullCompletely` stops off-screen evaluation too, but pauses
  its state progression. Choose by whether unseen transitions must finish, and keep Update When Offscreen off on skins.
- Keyframes: scale curves cost more than position and rotation; a constant curve equal to the scene's value doesn't write.
- A one-shot Legacy clip (a grow, a pop, a settle, a sink) uses WrapMode.Once, never ClampForever: a ClampForever
  state never stops, so every object left grown re-writes its last frame each frame for the rest of the session.
  Once stops on its last key (check that key is the rest pose), and switching the object off and on still
  restarts it. Measured in the editor with every road piece built: 83 clips sampling, legacy animation 0.16 ms a
  frame; with Once, 9 and 0.11 ms.
- A health bar costs a draw per plate (a backing and a fill), so its cull distance is a draw-call budget: in a staged
  worst case of 40 hurt enemies on one road, bars seen within 8 m added 20 draws to 164 and within 25 m added 80, with
  no change in set-pass calls (one material).
- Particles cost overdraw first. Their automatic culling only works in procedural mode, which world-space simulation, rate
  over distance, gravity curves or script edits break; keep counts and sizes small, and prefer a mesh with a short clip.
- A particle system serialized in a scene costs about 115 KB of YAML (measured on SDK 4.0.37), so a pool of a few hundred (every pooled shot,
  impact, trail and coat) makes the scene tens of megabytes and GitHub refuses a file over 100 MB. Build each distinct
  look once as a prefab and make every pool member an instance of it, renamed; the scene then stores a reference and
  the few overrides (position, rotation, shape size). Name the prefab by a hash of its settings so a changed look
  makes a new prefab instead of silently editing the ones other members use.

## Audio

Audio is rarely what limits a frame; get the import settings right once and spend the effort on draws. Unity re-encodes
every clip as its import settings say (Vorbis on Android), and the runtime cost is the load type (memory) and how many
voices decode at once (CPU). A world's bundle carries no Project Settings, so the host app's audio settings (sample rate,
DSP buffer, voice limit, spatializer) apply on the headset whatever this project says; budget about 12-16 world sounds
playing at once.
- **Sources are lossless.** A lossy source re-encoded to Vorbis loses quality a second time, so keep WAV masters:
  The sound script downloads voice as 24 kHz PCM (speech has almost nothing above 12 kHz) and effects as 48 kHz WAV, falling
  back to lossy formats only when the plan refuses. MP3 never for a loop: its encoder padding leaves a gap at each
  repeat; trim a loop to its exact sample count (`sound.py sfx --loop --seconds N` does).
- **Levels are set in the file, by a plain gain.** Targets: voice and stingers -18 LUFS, music -22, ambience beds -26,
  one-shots peaked to -1 dBTP but no louder than -16 LUFS (a dense two-second shimmer peaked alone lands near -12 and
  hurts), mixed with the AudioSource's volume; everything under a -1 dBTP ceiling. ffmpeg's
  `loudnorm` measures but quietly compresses short clips, so measure with it and apply `volume=<gain>dB` (sound.py does
  both). Unity's Normalize stays off.
- **Preload on** for everything played on cue (voice, effects, stingers): off, the first play waits for the clip to load.
  Load In Background for voice and music, so loading the world doesn't wait on them.
- Spatialise only nearby sounds; plain panning for far or ambient ones. Mono for anything positioned; stereo only for
  2D stingers, ambience beds and music. Doppler off on every positioned source (`SoundKit` does it): a teleport moves the
  listener in one frame and bends the pitch of everything in range.
- Short, frequent dull effects (groans, footsteps, thuds, foley): Decompress On Load, ADPCM, 22,050 Hz, mono (measured on SDK 4.0.37). Bright
  ones (shots, metal, chimes) keep their sample rate, since 22,050 Hz cuts everything above 11 kHz. Longer sounds and
  ambience: Compressed In Memory.
- Voice lines: Vorbis at quality 0.7, mono, Compressed In Memory. Side by side with the WAVs (decoded from Unity's own
  import) it sounds the same, at about a ninth of the size; kept as PCM, forty lines of a shopkeeper cost 16 MB (measured on SDK 4.0.37) of
  download and as much memory once loaded.
- Music in the bundle goes Vorbis Compressed In Memory, or Streaming for long tracks, as the SDK's audio check on its [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page advises, with the memory each choice costs.
  Better still, play page music through Banter's `AudioStream` over HTTP, which never touches the bundle: MP3, WAV and
  Opus play the same on every device, a name containing `music` follows the player's Music Volume slider, and cover art
  in an MP3 is dead weight (`ffmpeg -i in.mp3 -map 0:a -map_metadata -1 -c copy out.mp3`).

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [components/audio.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)
- [components/player-setup.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/player-setup.md)
- [building-in-unity/large-worlds.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/large-worlds.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
