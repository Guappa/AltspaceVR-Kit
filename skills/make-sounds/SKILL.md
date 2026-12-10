---
name: make-sounds
description: "Use when a world needs sound effects, music, voices or ambience: generating them with ElevenLabs and sending numbered previews, levels and loudness, replacing or importing a sound, import settings and what playback costs on Quest."
metadata:
  category: "sound"
  sdk-checked: "4.0.44"
  sdk-checked-on: "2026-12-09"
---

# Make sounds

## Sounds and voices (ElevenLabs)

The kit's `tools/sound.py` (in a world: `page/node_modules/altspacevr-kit/tools/sound.py`; needs Python with NumPy) makes sound effects (`sfx`), speech in a voice (`speak`), and turns a recording into a voice
(`change`), each as a 16-bit WAV levelled to its kind (`--kind voice|stinger|music|ambience|oneshot`, see
Import and playback below; stingers and music stay stereo); `voices` lists the account's voices with their ids. Each run prints the format
it got, the gain and the resulting loudness. The key comes from the
`ELEVENLABS_API_KEY` user environment variable, which the user sets in their own terminal; it never goes into a file or
the chat.

- Send every generated sound to the user as a preview (`SendUserFile`) before hooking it up; they judge sound, not the
  script. Make two or three takes of a short effect and send them together, numbered, so a pick is one word.
- A character's non-verbal sound (a groan, a sigh) keeps their voice: generate it as a sound effect and run it through
  `change` with the character's voice id, rather than asking speech for words it can't say.
- Name the take that was kept in the world's audio manifest beside its prompt, so a redo starts from what worked.

## Import and playback

Audio is rarely what limits a frame; get the import settings right once and spend the effort on draws. Unity re-encodes
every clip as its import settings say (Vorbis on Android), and the runtime cost is the load type (memory) and how many
voices decode at once (CPU). A world's bundle carries no Project Settings, so the host app's audio settings (sample rate,
DSP buffer, voice limit, spatializer) apply on the headset whatever this project says; budget about 12-16 world sounds
playing at once.
- **Sources are lossless.** A lossy source re-encoded to Vorbis loses quality a second time, so keep WAV masters:
  The sound script downloads voice as 24 kHz PCM (speech has almost nothing above 12 kHz) and effects as 48 kHz WAV, falling
  back to lossy formats only when the plan refuses.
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
- **Loops:** trim a loop to its exact sample count (`sound.py sfx --loop --seconds N` does), crossfade its last second
  into its first, and encode it Ogg Vorbis, never MP3, whose encoder padding leaves a gap at every repeat.
- **Audio:** a replacement sound keeps the source, envelope and timing it replaces; only the clip changes. Trim leading
  silence, except a stinger's lead-in (Placing sounds, below). Set its level by what reaches the listener, not by the
  old clip: integrated loudness (ffmpeg `ebur128`) plus the source volume, its envelope peak and the rolloff at the
  listener's distance, compared with the world's other sounds. Matching the old clip copies its mistakes; a distant
  flyby at -36 LUFS under a 0.4 envelope 72 m away is inaudible. A 3D source plays mono: when a recording's channels
  hold different sounds (low correlation), sum them rather than average, or the downmix loses several dB. Any clip over
  10 s, a one-shot as much as a loop, imports Vorbis Compressed In Memory: the Builder flags PCM or Decompress On Load
  otherwise.
- A voice that must reach everyone yet come from one place (a boss in a cave) is a 3D source whose no-falloff distance
  (linear rolloff's min distance) spans the whole play area: full volume everywhere, panned from where it stands.
  Distance and a cave go into the file: cut the boom (measured on SDK 4.0.37) (high-pass about 110 Hz, a few dB off around 180 Hz), add a smooth
  tail (ffmpeg `afir` with a dark, exponentially fading pink-noise impulse after a ~45 ms gap, at about a third of the
  dry level) and soften the top. Discrete echoes (`aecho`) read as a pipe or a sewer. The tail lengthens the clip, so
  check it against the 10 s compression rule afterwards.
- A generated voice line can stop while its own reverb is still sounding, which sounds like a word cut short. Extend only
  the end: a tail convolved from the last moment, matched to the level at the cut and fading to silence, the voice's
  samples untouched (the sound script does it for every voice take). Reverb over the whole clip muffles the voice.

## Placing sounds

- A sound for a change goes on one silent BS Audio Source per spot holding the clips (play on awake off), played by
  index with `PlayOneShot`: a source that plays when its object switches on also plays for every object left on at load.
- Sounds that repeat all game (shots, impacts, a crystal's hum) fade linearly to silence across part of the field, not
  all of it: about 35 m for a weapon firing, 28 m for impacts and an enemy's dying cry, 8 m for a looping hum.
  Much shorter and a player hears nothing unless standing at a tower (18 m left the terrace silent); heard across the
  whole map, every turret at once becomes a din. A looping hum may play on awake: at load it stops when the page hides
  its object, and from the arrival point it is out of earshot.
- A sound that belongs to a prop (radio chatter at a console) is declared by the prop's design like its light: a looping
  3D source on the prefab with a short linear range, so it moves with the prop and is only heard standing at it.
  Occasional ambient sounds (hull creaks, something in the ducts) are silent sources at several spots that the page
  plays one at a time after a random gap, picked per player; a creak that carries through floors gets a partial spatial
  blend and a long range.
- A scare's stinger (the film cue: a swell and a hit) is its own source on the scare object, standing at the reveal and
  starting with it. Generate it to the scare's timing so the hit lands on the reveal, and keep its lead-in untrimmed,
  since the silence is part of that timing. Give it a range that covers the approach and stops short of other rooms, so
  a shared scare doesn't cue players who are nowhere near it.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/audio.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
