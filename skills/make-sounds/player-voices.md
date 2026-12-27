# Shape how players' voices sound

The app carries voices and fades them with distance. A world can let one place be heard by the whole room, and give a room an echo.
Both work on real voices in the app (tried with two people, SDK 4.0.50). *Needs a headset test:* what the echo costs on Quest.

## A place the whole room hears

For a stage, a podium, a classroom's front, a judge's bench, a quiz host's desk or a question spot in the audience. The
SDK's [Megaphone Volume](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md#megaphonevolume) does the work:
whoever stands in its box is heard across the room.

- **Make the box as large as the place, and show it.** A box over a whole stage also carries the people whispering at its edge. Mark
  its floor (a mat, a rug, a painted square) with a sign that says the room hears whoever stands there. Try it seated, and with
  the smallest and tallest player the world allows.
- **Set how far it carries** in the world's
  [settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md#megaphone). Distance alone
  fades it, so walls don't stop it: measure from the box to the farthest listener and to the nearest room that shouldn't hear it.
- **Give it an on/off switch** where people also just stand and talk. The page can't reach the volume, so a graph does it:
  1. On Click on the button reads one space state value and writes the other of `ON` and `OFF`.
  2. On Space State Value Changed switches the holder of the volume on or off, and the word on the button with it. That
     event also tells a late joiner, so everyone's copy agrees
     ([triggers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)).
  3. An empty value counts as on, so the place works before anyone has pressed.
- Give each place its own switch and value: a speaker's desk stays on while question spots are off. Put the sign's promise under the
  same holder, so it is gone when it isn't true.
- It switches only the volume. Players keep their own megaphone setting, and moderators theirs.

## An echo that belongs to a room

For a cave, a church, a tunnel, a stairwell, a bathroom or a stadium. Unity's
[Audio Reverb Zone](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AudioReverbZone.html) adds it to voices too, but it is a
ball, which never fits a room and leaks through its walls. So one zone covers the whole world and a graph decides when this player
hears it:

1. Put one Audio Reverb Zone on an object of its own, switched off. Set its minimum distance larger than the world and its maximum
   beyond that.
2. Keep the room as a box in a variable (several for an odd shape). Ten times a second a graph asks whether the local player's head is
   in it.
3. Going in or out, fade the zone's `room` value over about 0.6 s between silent and its full strength, and switch the object
   off once it is silent. Switched at once, it clicks.

- **It goes by where the listener is.** Someone in the cave hears every voice with an echo, also one from outside, and someone outside
  hears none.
- **Keep the world's own sounds out**, unless they should echo as well: turn on
  [Bypass Reverb Zones](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md) on every Audio Source, hidden ones
  included, and on each one added later. A sound with reverb in its file would get it twice. The app's own sounds and a
  browser's can't be kept out from the scene.
- **Start from a preset and go fainter.** The Cave preset suits a cave. In a hall people talk in, words must stay easy to follow: a full
  strength near -1200, a decay of about 1.7 s and high tones that die sooner gave a faint echo (measured on SDK 4.0.50).
- One zone serves several rooms: keep a strength and a decay for each box, and set them on the way in.

## Check it

With two people in the app: talk in the middle of the place, at its edge, in the next room and outdoors, and listen from each. Press a
switch while someone stands in its place talking, and join late while it is off. SDK local multiplayer has no voices
([local testing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)).
