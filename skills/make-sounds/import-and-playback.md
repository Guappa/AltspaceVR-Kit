# Importing sounds and playing them well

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
  hurts), then mixed with the AudioSource's volume ([SKILL.md](SKILL.md), Comfortable volumes); everything under a -1 dBTP ceiling. ffmpeg's
  `loudnorm` measures but quietly compresses short clips, so measure with it and apply `volume=<gain>dB` (sound.py does
  both). Unity's Normalize stays off.
  Judge a one-shot by its maximum short-term loudness as well (the highest 3 s window, which ffmpeg `ebur128` prints as
  S), since a short clip's integrated figure averages in its silence; EBU's rule for short items keeps that maximum
  within 5 LU of the programme's level ([R128 s1](https://tech.ebu.ch/docs/r/r128s1.pdf)), and we recommend the same
  against the bed a one-shot plays over. Then check the whole mix: record the app's output over a busy stretch of a
  session and measure it the same way, so no sound stands out of what a player actually hears.
- **Preload on** only for cues that must land on time (a hit on an action, a click under a button, a stinger timed to a
  reveal): with it off, the first play waits for the clip to load
  ([AudioClip](https://docs.unity.com/en-us/engine/current/manual/audio/reference/class-audio-clip)). Everything else
  (voice lines, music, ambient one-shots) preloads off with Load In Background, so loading the world waits on none of
  it, as [Meta's audio guidance](https://developers.meta.com/horizon/documentation/unity/unity-audio/) advises for every
  clip.
- Spatialise only nearby sounds; plain panning for far or ambient ones. Mono for anything positioned; stereo only for
  2D stingers and music (`sound.py` makes ambience beds mono, so they can be placed). Doppler off on every positioned source: a teleport moves the
  listener in one frame and bends the pitch of everything in range.
- Short, frequent dull effects (groans, footsteps, thuds, foley): Decompress On Load, ADPCM, 22,050 Hz, mono (measured on SDK 4.0.37). Bright
  ones (shots, metal, chimes) keep their sample rate, since 22,050 Hz cuts everything above 11 kHz. Longer sounds and
  ambience: Compressed In Memory.
  For PCM and ADPCM clips, Optimize Sample Rate picks the rate from the clip's highest content
  ([AudioClip](https://docs.unity.com/en-us/engine/current/manual/audio/reference/class-audio-clip)), the simpler way to
  make that choice per clip.
- Voice lines: Vorbis at quality 0.7, mono, Compressed In Memory. Side by side with the WAVs (decoded from Unity's own
  import) it sounds the same, at about a ninth of the size; kept as PCM, forty lines of a shopkeeper cost 16 MB (measured on SDK 4.0.37) of
  download and as much memory once loaded.
- Music in the bundle goes Vorbis Compressed In Memory, or Streaming for long tracks, as the SDK's audio check on its [performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page advises, with the memory each choice costs.
  Better still, play page music through Banter's `AudioStream` over HTTP, which never touches the bundle: MP3, WAV and
  Opus play the same on every device, a name containing `music` follows the player's Music Volume slider, and cover art
  in an MP3 is dead weight (`ffmpeg -i in.mp3 -map 0:a -map_metadata -1 -c copy out.mp3`).
- A world can bring its own AudioMixer: its groups, effects and snapshots still apply and feed the app's mixer, one
  mixer per volume slider, so music and effects take separate mixers
  ([audio](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md), Volume and mixers). Use it for
  ducking (a Duck Volume effect on the ambience and music groups, fed by a send from the voice group, so a line cuts
  through without a level written per clip) and for per-area snapshots (a cave's reverb and a muffled outdoors),
  switched by a zone's Visual Scripting graph calling the snapshot's Transition To; check the graph with the SDK's
  [Build Validation](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md#build-validation).
  A source the page adds after loading skips the app's mixer, so players' volume sliders miss it.
- Give voice and music a higher priority than trivial sounds on their Unity Audio Source in the inspector, which the BS
  Audio Source keeps ([audio](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)): when more
  sounds play than the app has voices, the lowest priority drops first, and a footstep then gives way before a line of
  dialogue does.
- **Loops:** trim a loop to its exact sample count (`sound.py sfx --loop --seconds N` does), crossfade its last second
  into its first, and encode it Ogg Vorbis, never MP3, whose encoder padding leaves a gap at every repeat. A loop that
  follows a speed (hoofs, an engine) is the drive graph's:
  [make-grabbables-and-seats](../make-grabbables-and-seats/drive-graph.md), Sound.
- **Audio:** a replacement sound keeps the source, envelope and timing it replaces; only the clip changes. Trim leading
  silence, except a stinger's lead-in ([SKILL.md](SKILL.md), Placing sounds). Set its level by what reaches the listener, not by the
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
