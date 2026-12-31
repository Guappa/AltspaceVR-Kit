---
name: make-sounds
description: "Use when a world needs sound effects (footsteps, doors), music, voices or ambience: generating with ElevenLabs and sending previews, loudness, comfortable volumes for music, ambience and effects (the world is too loud or too quiet), a sound settings panel where each player turns sounds up, down or off, replacing or importing sound, rolloff, mixers, ducking, voice priority and Quest cost. Also a music player with a playlist, shuffled tracks and crossfades; mute named sound groups for everyone; sound variation with a shuffle bag, minimum gaps and cooldowns so cues never overlap or repeat too soon; ambience placed along paths or around areas or objects, normalized overlapping emitters and blending between areas; players' voices, such as a stage or podium the whole room hears (a megaphone area) and an echo on voices in a cave or church; an equaliser or audio visualiser that moves to the music. Also when players hear different random sounds for the same event."
metadata:
  category: "sound"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Make sounds

## Files beside this one

Before you plan or build, open each file whose line matches the task.

- [import-and-playback.md](import-and-playback.md): open it when a sound file goes into the world or is replaced: loudness, import settings, loops, mixers, ducking, voice priority and what sounds cost on Quest.
- [streamed-music.md](streamed-music.md): open it when the world plays music from a playlist, with shuffle, skipping or crossfades.
- [variation-and-ambience.md](variation-and-ambience.md): open it when a sound repeats too soon or overlaps itself, and when ambience follows a path, an area or several objects.
- [sound-settings.md](sound-settings.md): open it when players turn sounds up, down or off for themselves, or someone mutes a group of sounds for everyone.
- [player-voices.md](player-voices.md): a stage or podium the whole room hears, and an echo on voices.

## Sounds and voices (ElevenLabs)

The kit's `tools/sound.py` (in a world: `page/node_modules/altspacevr-kit/tools/sound.py`; needs Python with NumPy) makes sound effects (`sfx`), speech in a voice (`speak`), and turns a recording into a voice
(`change`), each as a 16-bit WAV levelled to its kind (`--kind voice|stinger|music|ambience|oneshot`, see
[import-and-playback.md](import-and-playback.md); stingers and music stay stereo); `voices` lists the account's voices with their ids. Each run prints the format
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

## Comfortable volumes

Every source gets a volume when it is made, never the component's default. An untouched source plays at full volume, and
in 2D it does so everywhere in the world
([audio](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)), which is how worlds end up far
too loud. The app's Master, Music and Gameplay sliders follow the player from world to world: someone who turned them
down for a loud world hears nothing in the next one, and someone who turned them up for a quiet one is blasted. So mix
every world to the same comfortable level, and never answer "too loud" with "turn your slider down".

Start each AudioSource's volume here, then adjust by ear (*needs an app test:* these starts are not yet checked in the
app or on a headset):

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
  as they are created (a sound panel, [sound-settings.md](sound-settings.md), can reach them too). Place the source in Unity where you can.
- Video players and browsers count as music in the mix: start them low too, and give a browser a rolloff, since by default
  it doesn't fade with distance. The rolloff works on PC only: on Quest a browser's sound isn't positioned, so its page's own
  volume is what keeps it down ([browser](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/bs-browser.md#sound)).
- A finished world lists each sound's clip loudness, volume and range in the audio manifest, so one that stands out shows
  before anyone hears it.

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

## Players' voices

A stage, podium or question spot the whole room hears, with a switch, and an echo on voices that belongs to one room (a cave, a
church, a tunnel): [player-voices.md](player-voices.md).

## Visualising sound

An equaliser or any shape that moves to the music is a graph, with no page code:

- Each frame the graph samples the spectrum with the SDK's audio nodes: the listener's spectrum catches whatever the
  player hears, a video player's sound included, and an AudioSource's spectrum reads that one source
  ([Visual Scripting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)). Don't count on a browser's sound: on Quest it
  plays outside the world ([browser](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/bs-browser.md#sound)).
- It groups the samples into a few bands, low to high, and drives one object per band as a level bar along its length
  (its scale on one axis, or a material value), easing toward each new level so it doesn't flicker. Mirror the rows on
  opposite sides from the same bands rather than sampling twice.
- Keep each band's object visible on its own: an overlay or effect drawn over the bars hides their glow.
- A graph sum node with an unconnected input counts it as 1, so a band summed that way sits at full: connect every
  input, or sum only the samples the band holds.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/audio.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)
- [components/special.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md)
- [javascript-api/scene-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
- [browser/bs-browser.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/bs-browser.md)
- [javascript-api/saving-data.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/saving-data.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [building-in-unity/builder.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/builder.md)
- [javascript-api/scene-api.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)
- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
- [visual-scripting/javascript.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)
