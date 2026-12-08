---
name: generate-sounds
description: "Use when a world needs sound effects, music or voices: generating them with ElevenLabs and sending numbered previews."
metadata:
  sdk-checked: "4.0.38"
  sdk-checked-on: "2026-12-08"
---

# Generate sounds

## Sounds and voices (ElevenLabs)

The kit's `tools/sound.py` (in a world: `page/node_modules/altspacevr-kit/tools/sound.py`; needs Python with NumPy) makes sound effects (`sfx`), speech in a voice (`speak`), and turns a recording into a voice
(`change`), each as a 16-bit WAV levelled to its kind (`--kind voice|stinger|music|ambience|oneshot`, see
[optimize-lights-effects-and-audio](../optimize-lights-effects-and-audio/SKILL.md); stingers and music stay stereo); `voices` lists the account's voices with their ids. Each run prints the format
it got, the gain and the resulting loudness. The key comes from the
`ELEVENLABS_API_KEY` user environment variable, which the user sets in their own terminal; it never goes into a file or
the chat.

- Send every generated sound to the user as a preview (`SendUserFile`) before hooking it up; they judge sound, not the
  script. Make two or three takes of a short effect and send them together, numbered, so a pick is one word.
- A character's non-verbal sound (a groan, a sigh) keeps their voice: generate it as a sound effect and run it through
  `change` with the character's voice id, rather than asking speech for words it can't say.
- Name the take that was kept in the world's audio manifest beside its prompt, so a redo starts from what worked.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [components/audio.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)
