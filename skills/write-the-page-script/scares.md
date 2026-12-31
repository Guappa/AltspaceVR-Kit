# Scripted scares and moving set pieces

## The scare

- A scripted scare (a creature running a route) is an object holding Legacy clips that play automatically, its sound on
  play-on-awake and any lights it animates. The page switches it off on load and on when the player walks into its
  trigger, which replays everything from the start, then off again after its length (switched on in the scene, as
  [SKILL.md](SKILL.md) says of objects switched off at load). Every part ends out of sight (the
  creature inside a duct, a light at zero), so a missed switch-off leaves nothing on show, and the route lives with the
  geometry it runs over (written by the generator), so moving that geometry moves the route. Make it impossible to miss:
  big enough to read from the trigger, under a light, with a sound that moves with it and a light that reacts.
- A scare's stinger: [make-sounds](../make-sounds/SKILL.md), Placing sounds.
- A scare is shared and rests between runs: whoever walks into its trigger asks for it, and its timer stores the start in space state, every
  player's copy plays it, and nobody can set it off again until a cooldown has passed. Several people each get to meet
  it over a visit, but never back to back, and a player loading in mid-cooldown reads the same time and waits it out.
- Every scare is one row in the page's scripted-event table (its object, triggers, length, cooldown, deck and state
  path, its start a shared event as in [shared-time.md](shared-time.md)), each with its own state path, so scares never block each other. A room with more than one way in gets a trigger
  inside each, all setting off the same event. A player standing on another deck skips the scare, since its sounds and
  lights carry through the floor.

## Its clips and sounds

- A creature that changes mid-scare (runs, stops to burst, runs on) plays one clip composed from its stretches, sampled,
  with a stretch able to hold a bone still (popped sacs stay gone). Something left behind (a splat of goo) fades over the
  scare's length, which runs past the creatures until the mark has gone and stays short of the cooldown.
- An animated material colour is keyed whole: keying only its alpha reads the other channels as zero, so the colour turns
  black. A delayed sound sits on a child a cue clip switches on at its moment (play-on-awake starts it then).
- Damage a scare leaves behind (a door dented by each blow) is a blend shape per blow on the damaged mesh, keyed in the
  scare's own clip: it lands exactly on its hit, costs one mesh rather than a copy per stage, and the scare's replay from
  its start puts every shape back to zero. Take the hit times from the sound itself (onsets: a jump of tens of dB within
  a few tens of ms) and scale each dent by its hit's level; times set by ear drift onto swells and miss quiet hits. A face
  lit only by probes shows no relief, so give it a realtime light that flares with the hits.
- A character move with its own sound (finger taps, a groan with a stretch) takes its contact times from that sound's
  envelope into one data file that both the clip builder and the page's sound delay read, and the rig build fails when a
  contact in the clip lands more than a frame off its sound. Swapping the take means remeasuring, never retiming by eye.
  Size the move for the room, not the hand: a 1 cm tap or a 10-degree lean doesn't read at shop distance, about 20
  degrees of finger swing and a 20-degree lean do.

## Checking it

- Judge a scare in Play mode, capturing frames at set times from where the player stands at its trigger: sampling clips
  in the editor misreported skinned bone scale, while Play mode shows what players see.
