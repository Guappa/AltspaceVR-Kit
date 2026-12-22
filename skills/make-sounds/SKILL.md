---
name: make-sounds
description: "Use when a world needs sound effects (footsteps, doors), music, voices or ambience: generating with ElevenLabs and sending previews, loudness, comfortable volumes for music, ambience and effects (the world is too loud or too quiet), a sound settings panel where each player turns sounds up, down or off, replacing or importing sound, rolloff, mixers, ducking, voice priority and Quest cost. Also a music player with a playlist, shuffled tracks and crossfades; mute named sound groups for everyone; sound variation with a shuffle bag, minimum gaps and cooldowns so cues never overlap or repeat too soon; ambience placed along paths or around areas or objects, normalized overlapping emitters and blending between areas; an equaliser or audio visualiser that moves to the music. Also when players hear different random sounds for the same event."
metadata:
  category: "sound"
  sdk-checked: "4.0.46"
  sdk-checked-on: "2026-12-14"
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
- A sound players should find by ear needs content above about 1500 Hz, where hearing locates a source
  ([Meta's sound design](https://developers.meta.com/horizon/design/immersive_sound/)): a low hum alone seems to come
  from everywhere. Ask the prompt for a bright part (a rattle, a hiss, a click) in anything positioned that matters.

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
  hurts), then mixed with the AudioSource's volume (Comfortable volumes, below); everything under a -1 dBTP ceiling. ffmpeg's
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
  2D stingers, ambience beds and music. Doppler off on every positioned source (`SoundKit` does it): a teleport moves the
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
  [make-grabbables-and-seats](../make-grabbables-and-seats/SKILL.md), The drive graph.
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

## Comfortable volumes

Every source gets a volume when it is made, never the component's default. An untouched source plays at full volume, and
in 2D it does so everywhere in the world
([audio](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)), which is how worlds end up far
too loud. The app's Master, Music and Gameplay sliders follow the player from world to world: someone who turned them
down for a loud world hears nothing in the next one, and someone who turned them up for a quiet one is blasted. So mix
every world to the same comfortable level, and never answer "too loud" with "turn your slider down".

Start each AudioSource's volume here, then adjust by ear:

| Sound | Start at |
| --- | --- |
| Ambience (wind, room tone, a hum) and background music | 0.1 |
| Effects (clicks, pickups, doors, impacts, particles, game cues) | 0.3 to 0.5: the low end for what repeats, the high end for what is rare and matters |
| Spoken lines players must follow | 0.5, raised only until the words are clear over the bed |

- **The clip decides the rest.** These starts suit a clip at about -16 LUFS. Measure the clip (`ffmpeg -i clip.wav -af ebur128
  -f null -`) and multiply the start by 10^((-16 - its LUFS) / 20): 6 dB quieter doubles the volume, 6 dB louder halves
  it. A bed the sound script levelled to -26 therefore starts near 0.3 and its music at -22 near 0.2; left at 0.1 they
  all but vanish. If the result passes 1, raise the file instead.
- **Judge the mix where players stand**, at arrival and in the busiest spot, with everything playing: two unrelated
  sounds at one level add about 3 dB, four about 6 dB. Two people talking at a normal distance must understand each
  other without raising their voices. When they can't, turn the bed and music down first.
- **Listen in the app with its sliders where a new player has them**, not where the last world left yours. Play mode
  skips the app's mixer, so it can't confirm the final level. Compare with a world known to be comfortable, without
  touching the sliders on the way.
- **Get each source on the right slider.** Music sits on or directly under an object with `music` in its name, and nothing
  else does, or players who turn music down lose effects with it
  ([audio](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md), Volume and mixers).
- **Sources the page adds need the most care**: no slider in the app reaches them, so set their volume and spatial blend
  as they are created and put them on the world's own sound panel (below). Place the source in Unity where you can.
- Video players and browsers count as music in the mix: start them low too, and give a browser a rolloff, since by default
  it doesn't fade with distance ([browser](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/bs-browser.md)).
- A finished world lists each sound's clip loudness, volume and range in the audio manifest, so one that stands out shows
  before anyone hears it.

## A sound settings panel for each player

Give every world with sound its own panel, offered without being asked: a slider for music, ambience and effects (and
voices or a video player where there are some), each with an on/off toggle. It fixes this world for one player without
touching the app's sliders, which would carry to the next world.

- The kit's `slider` and `toggle` (`altspacevr-kit/ui`) make the rows. Run each slider from 0 to 2 in steps of 0.1 with
  the format `0%` and start it at 1, so 100% is the world's own mix and a player whose app sliders are low can go louder.
- Keep each source's authored volume as its base, read once at load, and write base x level x (on ? 1 : 0), held to 1.
  Never multiply the current volume, which drifts with every press.
- The page writes `volume` on the group's BS Audio Sources, which reaches only this player. A group whose graph or
  player already sets volume takes its level there instead, or the two overwrite each other: `wireAmbience`'s `set`
  and `musicPlayer`'s `volume` (both 0 to 1, so scale and hold the result), or a message to the graph.
- These levels are personal: they never go in space state. Muting a sound for the whole room is `wireSoundGroups`
  (Named sound groups, below), kept apart, and a sound plays only when both allow it.
- Remember the choices on the device: a slider's `rememberAs` keeps its own; a toggle is kept through `savedChoices`
  (`altspacevr-kit/sdk`). Turning a group off leaves its slider where it was, so turning it on brings the old level back.
- Find the sources first, then build the sliders at load even while the panel is hidden: a slider calls `change` with
  the remembered level as it is built. Start music and beds from the page after that (play on awake off), or a player
  who muted them hears a burst on every visit.
- Plus and minus buttons beside or instead of a slider suit players who find dragging hard: one step a press, with the
  level shown between them. A slider's `set` moves the rail without calling `change` or saving, so with buttons keep the
  level in `savedChoices`, skip `rememberAs`, and have both controls go through one function that applies, saves and shows it.
- Play a short sample of the group when its effects or voice level changes, since nothing may be playing to judge by.
- Put it where players look: a board near the arrival point, and a radial option or a summoned panel to reach it from
  anywhere ([write-the-page-script](../write-the-page-script/SKILL.md), Following panels). Name the rows in plain
  words: Music, Ambience, Effects.
- Check in the app with two players: one mutes music and the other still hears it; leaving and coming back keeps the
  choice; 0% is silent; 200% doesn't distort.

## Placing sounds

- A sound for a change goes on one silent BS Audio Source per spot holding the clips (play on awake off), played by
  index with `PlayOneShot`: a source that plays when its object switches on also plays for every object left on at load.
- A sound heard over and over (footsteps, impacts, pickups) is a pool of takes in the source's clips, played round-robin
  or at random without the same take twice in a row, with a small random pitch and volume change on each play (a few
  percent) set by the graph for scene cues or the page for game decisions on the BS Audio Source
  ([audio](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)) before it plays; voice keeps
  its pitch. A random roll on each copy differs per player: when everyone must hear the same take, roll once and sync
  that choice with the event, then have each copy play it.
- Sounds placed where things happen (hits across a field) come from a few positioned sources the page moves. The SDK has
  no call that plays several at once, so the kit's `soundPool` (`altspacevr-kit/sdk`) gathers the sounds asked for in
  one turn of the page: a clip asked for twice side by side plays once, a turn never plays more than the pool holds,
  and each source is moved and the move awaited before it plays, so it never sounds from where it last was
  ([GameObject API](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/gameobject-api.md)).
- We recommend a custom rolloff curve on positioned sources: inverse-distance near the source (half the level for each
  doubling of distance, as [Meta's sound design](https://developers.meta.com/horizon/design/immersive_sound/) describes)
  with a linear tail to silence at the range, because a linear fade sounds flat close to the source and a logarithmic
  one never ends; alternative: plain linear, simpler and predictable for distant cues. The ranges below hold for either.
- Sounds that repeat all game (shots, impacts, a crystal's hum) fade to silence across part of the field, not
  all of it: about 35 m for a weapon firing, 28 m for impacts and an enemy's dying cry, 8 m for a looping hum.
  Much shorter and a player hears nothing unless standing at a tower (18 m left the terrace silent); heard across the
  whole map, every turret at once becomes a din. A looping hum may play on awake: at load it stops when the page hides
  its object, and from the arrival point it is out of earshot.
- A sound that belongs to a prop (radio chatter at a console) is declared by the prop's design like its light: a looping
  3D source on the prefab with a short linear range, so it moves with the prop and is only heard standing at it.
  Occasional ambient sounds (hull creaks, something in the ducts) are silent sources at several spots that the page
  plays one at a time after a random gap, picked per player; a creak that carries through floors gets a partial spatial
  blend and a long range.
  Ambience is those spot sounds over a 2D bed loop with nothing recognisable in it (wind, room tone, a far hum), so its
  repeat never shows; a bird call or a cough in the bed is heard repeating within a minute, so it goes in the pool
  instead.
- A scare's stinger (the film cue: a swell and a hit) is its own source on the scare object, standing at the reveal and
  starting with it. Generate it to the scare's timing so the hit lands on the reveal, and keep its lead-in untrimmed,
  since the silence is part of that timing. Give it a range that covers the approach and stops short of other rooms, so
  a shared scare doesn't cue players who are nowhere near it.

## Streamed music and playlists

Use the native [Audio Stream](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md#audio-stream)
alone for a fixed URL, live station or hosted M3U/HLS playlist. It already decodes, buffers and advances those playlists.
Use `musicPlayer` (features) only for page-owned track lists, selecting tracks from game/content decisions,
shuffle order, transport controls or crossfades between independent streams. It does not decode audio.

- Place one or two Audio Streams and their channel sources in Unity. Bind each with
  `audioStreamDeck(scene, holder, { graph })` (sdk), after unity-loaded. A stream cannot be created by the page;
  its lifecycle and status calls are documented on the audio page. Keep the stream and graph holders active.
- Give `musicPlayer([deck]` or `[first, second], options)` the world's tracks (unique id, absolute HTTP(S) url,
  optional seconds), order (in-order or shuffled), fadeSeconds, loadTimeoutMs and volume. Call `play()`,
  `pause()`, `choose(id)`, `next()`, `previous()`, `volume(value)` from the world's controls; call
  `update(performance.now())` on a modest status-poll interval chosen by the world and after a press.
  The player serializes updates; it sends no per-frame volume writes.
- With two decks, a known track length starts the next stream near the end; the outgoing deck remains audible
  until the incoming stream reports Playing. With unknown lengths it advances at the native Stopped state.
  Supplied lengths are estimates when a stream stalls; test the transition on a slow connection.
  One deck fades to silence, changes the URL and fades back in. These are local playlists, not synchronized radio.
- The native stream has Play and Stop, with no pause/seek. Pause fades out and stops; Play restarts the selected
  track. A player that needs true seek/pause uses a native media component supporting it, not a fictional stream API.
- The failure callback receives actionable text; load timeout, decoder failure and bridge rejection are tested.
  Consecutive failures stop after the playlist's count; Play retries. Dispose the player when leaving, and stop the
  world's polling timer. It disposes its decks, listeners and pending envelope acknowledgements.

### Native deck envelope

*Needs an app test:* build one shared Script Graph asset for the deck envelope, with per-instance source references
and Return IDs. Use [graph messages](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)
and the [allowed member nodes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md#build-validation).
The graph, not the page, executes the ramp:

1. Object variables: Sources (the deck's AudioSources), Gain=0, Volume=1, From=0, Target=0, Start=0,
   Seconds=0, Serial=0, Pending=false. On Start writes every source volume to zero.
2. On BS Callback for `<graph>:fade`: strip JSON quotes, split on `|`, parse Serial, Target and Seconds
   with String To Float Invariant Culture. Capture From=Gain and Start=Time.unscaledTime; set Pending=true.
   The payload is `serial|gain|seconds`, including a zero-duration reset before loading.
3. On Update, while Pending, set progress to 1 if Seconds is zero, otherwise Clamp01((unscaledTime-Start)/Seconds).
   Set Gain=Mathf.Lerp(From, Target, progress). Write each AudioSource.volume=Gain*Volume.
   At progress=1 clear Pending and Send Page Message `<graph>:faded:<serial>` to the stream holder with its BS Object Id.
   Convert Serial to invariant whole-number text. Each command acknowledges once, including zero duration.
4. On BS Callback `<graph>:volume`, parse its numeric JSON text, clamp to 0..1 and set Volume, then apply Gain*Volume
   to all sources without restarting the ramp. The world may apply a perceptual curve before calling volume.
5. Test a fade reversal, two decks crossfading, missing completion messages, a stopped graph, and disposal mid-fade.
   The page times out missing acknowledgements instead of assuming a bridge send means the fade finished.

## Named sound groups

`wireSoundGroups(scene, store, room, { path, tag, groups, mayChange, ownership, changed })` (features) keeps the room's
muted group names under its host's guard, using the existing request channel. Supply the group's names and
`mayChange(uid, owner)`: the host evaluates every request, including its own, with owner proof from the channel;
for host-or-owner use `owner || uid === room.host`. The UI uses `view().mayAsk` only to decide what to show.
`setMuted(name, boolean)` requests a value against the current serial; repeats and stale requests do nothing.
The initial read and subsequent records restore late joiners, and the new host inherits the mute state.
`changed(mutedNames)` applies it to the world's sound bindings, including ambience gains and music volume.
`dispose()` stops resends and request handling. Keep personal mute separate from room mute.

For settings only the owner/moderators ever write, prefer native protected state and graph state listeners;
the host route is for world-defined permission rules. [Share state](../share-state-and-sessions/SKILL.md) owns
protected keys and their trust limits. Muting existing sources/mixer groups remains native
([audio](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)); the page only decides whose change is allowed.

## Sound variation and pacing

Native AudioSources and graph timing own playback. `shuffleBag(items, below?)` (math) supplies choices for page
game decisions: every distinct item once per bag, with no adjacent repeat across bags when there is a choice.
An empty bag returns undefined; one item repeats. Inject a seeded integer draw below a bound for reproducible games.
`cueScheduler(cues, minimumGapSeconds, below?)` (features) combines this with cue ids, durations and cooldowns,
all supplied by the world. `next(nowSeconds)` admits one cue or returns null; a blocked choice stays pending
instead of skipping the bag. `finish(nowSeconds)` reports an actual early stop, starting the gap and cooldown there.
Cooldowns count from the end, not the start. `readyAt()` gives the next possible decision time; `reset()` clears the visit.
This is admission policy with an injected clock, not a playback timer or a queue of sounds that all fire later.

For autonomous scenery, implement the same bag and gap variables directly in a graph. For page-owned content,
the graph requests a decision on its timer, plays the returned clip natively and waits until the returned readyAt
before asking again. Use the same monotonic clock for all scheduler calls. Give a cue its full audible duration,
including tails; reset only after stopping active playback. When a shared event needs the same take, the host
chooses and shares its id using the existing event path, never each listener drawing separately.

## Ambience around areas or objects

Use native looping spatial AudioSources first. `pointsAlongPath(points, spacing, closed)` (math) supplies authoring
positions along a path, or a closed outline around an area or object. Spacing carries over corners and a closed
outline has no duplicate seam. `nearestOnPath(listener, points)` is the pure projection for authoring checks;
it returns null for an empty path. A prop's emitter points are children, so native transforms carry them with it.
For a long continuous sound, a graph may instead place one source at the nearest path point using the same
segment projection: clamp(dot(listener-start, end-start)/lengthSquared), treating a zero-length segment as its start.

*Needs an app test:* one shared ambience graph owns all channels that overlap. Store the emitter references,
base gains, correlation groups, area colliders, blend distances and fade rates as world configuration.
Use Get Local User State for live listener position, never page pose-update. See
[graph nodes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md) and
[AudioSource](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md).

1. Each frame in the graph, find distance from the listener to each area's Collider.ClosestPoint; inside is zero.
   Raw area weight is 1-SmoothStep(0, blendDistance, distance). For a global fallback area use
   max(0, 1-max(rawWeights)); divide all weights by their sum when that sum exceeds 1.
   Thus an overlap blends areas without making their combined level louder, and outside them the fallback takes over.
2. For each correlated group (copies of the same recording), evaluate each emitter's native attenuation curve at
   its listener distance. For a linear curve use Clamp01((maxDistance-distance)/(maxDistance-minDistance)).
   Ease areaWeight/pageLevel with MoveTowards using delta time and the world's rate, then compute
   heardWeight=baseGain*areaWeight*pageLevel*attenuation using those eased values.
   Normalizer=max(heardWeights)/sum(heardWeights), or zero when silent. Muted or inactive areas contribute zero.
   A single source gives 1; two equally audible copies give 0.5 each. Keep unrelated recordings in separate groups.
3. Native source volume is baseGain*normalizer*areaWeight*pageLevel. Do not multiply attenuation again: the native
   source applies it. Use the same eased areaWeight/pageLevel values used to calculate heardWeight.
   Keep a shared group's normalization common to its sources; never smooth those sources independently.
4. The page wires `wireAmbience(scene, [{ name, graph, gain }])` (features) and calls `set(name, gain, muted)`
   only when content/permissions/settings change. Each channel listens to `<graph>:level` as a number, parsed
   invariantly. `restore()` resends current effective gains after a graph reset; `dispose()` silences them.
   The graph receives levels, not listener positions. Build all configured channel listeners in the shared graph.
5. Check endpoints, corners, a moving prop, overlapping copies, leaving every area and a zero sum. Compare loudness
   at a junction with one source enabled, then all copies. Test on Quest with the world's voice budget.


## Visualising sound

An equaliser or any shape that moves to the music is a graph, with no page code:

- Each frame the graph samples the spectrum with the SDK's audio nodes: the listener's spectrum catches whatever the
  player hears, a video player or a browser's sound included, and an AudioSource's spectrum reads that one source
  ([Visual Scripting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)).
- It groups the samples into a few bands, low to high, and drives one object per band as a level bar along its length
  (its scale on one axis, or a material value), easing toward each new level so it doesn't flicker. Mirror the rows on
  opposite sides from the same bands rather than sampling twice.
- Keep each band's object visible on its own: an overlay or effect drawn over the bars hides their glow.
- A graph sum node with an unconnected input counts it as 1, so a band summed that way sits at full: connect every
  input, or sum only the samples the band holds.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/audio.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)
- [browser/bs-browser.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/bs-browser.md)
- [javascript-api/saving-data.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)

- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)

- [visual-scripting/javascript.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)
