# Snowfall that follows each player

`AltspaceVRKit.Environments.PlayerSnowfall` builds it: `Build(new PlayerSnowfall.Settings { name, folder, flakes,
halfWidth, spawnHeight, stopAtRoofs })`, or `Tools/AltspaceVR-Kit/Add snowfall that follows each player`. Add the system to the
graph's Particles list, name it in the page's `particles`, and switch it on in the presets that snow.

- It rides on the SDK's Attached Object, set to attach itself at start: each page attaches its own copy to its own
  player only, so every player has snow around them and none sees anyone else's emitter, with no page code and no
  per-frame writes
  ([components/vr-interaction.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md),
  AttachedObject).
- It follows the body, not the head, so looking about doesn't swing it. Flakes are born on a square above the player
  and live in world space with a world-space fall, so they stay where they fell as the player walks and don't lean
  with them. A player who teleports sees the new spot fill over a few seconds, like snow starting.
- `stopAtRoofs` kills a flake on the first collider it meets, so none falls through a roof into a room; it costs a
  little CPU per flake. Turn it off in a world with no roofs.
- Flakes are born `spawnHeight` above the hips, 5 m unless set. Under a roof higher than that they are born indoors, below
  it. Raise `spawnHeight` over the tallest roof players walk under, so the roof catches them; the flakes live long
  enough to reach the feet from any height, but the same count spread over a taller column reads thinner at eye level.
- An interior too tall for that (a hall, a hangar) hides the snowfall for whoever stands in it. A look can't, since
  it switches the snow for the whole room, and there is no indoor flag like Weather Reach: the flakes draw with the
  SDK's particle shader, which reads no kit value, and the SDK runs no C# of the world's in the app. The page and a
  graph can:
  - A box trigger over the interior with BS Object Id and BS Collider Events, as any zone
    ([write-the-page-script](../write-the-page-script/scene-objects.md), Trigger zones). The page watches it with
    `watchLocalPresence(zone, (inside) => scene.SendToVisualScripting("snowfall:indoors", inside))` from
    `altspacevr-kit/sdk`, which counts body, head and feet and ignores hands.
  - A small graph on the snowfall: On BullSchript Callback Received with Return ID `snowfall:indoors` sets the
    Particle System Renderer's `enabled` to whether `Data` is `false`. Both are on the app's list
    ([building-in-unity/what-content-may-use.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/what-content-may-use.md),
    Script graphs in objects).
  - Hide the renderer rather than stop the system: the look keeps its own play and stop at the fade's midpoint, and a
    player stepping back out walks into snow already falling. Each page hides only its own player's snowfall, so the
    flakes past the hall's windows go too; keep the zone to the interior.
- The look starts and stops it at the fade's midpoint, and stopping lets the flakes already out finish falling.
- Play mode attaches the snow to the local player as the app does
  ([local testing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/local-testing.md)); what other players see
  takes local multiplayer or the app.
- The flakes draw with `BS/Mobile/Particles/Alpha Blended`
  ([shaders/particles-alpha-blended.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/particles-alpha-blended.md)),
  a small soft dot the builder makes once.
