# Sound settings and named groups

## An optional sound panel for each player

When a creator wants players to set this world's levels for themselves, offer a small panel: a slider for music,
ambience and effects (voices or a video player where there are some), each with an on/off toggle. It changes this world
for one player without touching the app's sliders, which carry to the next world.

- The kit's `slider` and `toggle` (`altspacevr-kit/ui`) make the rows; a 0 to 2 range starting at 1 keeps 100% as the
  world's own mix. Keep each source's authored volume as its base and write base x level x (on ? 1 : 0), held to 1,
  never a multiple of the current volume.
- A group whose graph or player already sets volume (`wireAmbience`'s `set`, `musicPlayer`'s `volume`) takes the level
  there instead. The levels are personal: they never go in space state, unlike muting for the room
  (`wireSoundGroups`, Named sound groups), and they're kept on the device (`rememberAs`, `savedChoices`).
- Build the sliders at load so remembered levels apply before music and beds start from the page.
- *Needs an app test:* the panel has not yet been checked in the app or on a headset.

## Named sound groups

`wireSoundGroups(scene, store, room, { path, tag, groups, mayChange, ownership, changed })` (features) keeps the room's
muted group names under its host's guard, using the existing request channel. Supply the group's names and
`mayChange(uid, owner)`: the host evaluates every request, including its own, with owner proof from the channel;
for host-or-owner use `owner || uid === room.host`. The UI uses `view().mayAsk` only to decide what to show.
`setMuted(name, boolean)` requests a value against the current serial; repeats and stale requests do nothing, and
several changes at once go to the host one after another.
The initial read and subsequent records restore late joiners, and the new host inherits the mute state.
`changed(mutedNames)` applies it to the world's sound bindings, including ambience gains and music volume.
`dispose()` stops resends and request handling. Keep personal mute separate from room mute.

For settings only the owner/moderators ever write, prefer native protected state and graph state listeners;
the host route is for world-defined permission rules. [Share state](../share-state-and-sessions/SKILL.md) owns
protected keys and their trust limits. Muting existing sources/mixer groups remains native
([audio](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/audio.md)); the page only decides whose change is allowed.
