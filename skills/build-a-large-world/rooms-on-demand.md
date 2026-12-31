# Load one area on demand

If the rooms are already in the scene, [switching off scenery](../make-scene-transitions/switched-areas.md)
leaves them loaded. Use an asset snippet when the page needs to bring a separate prefab in and remove it.
Start with a doorway the player can wait outside. Keep the spawn, its floor, each area's trigger zone, return controls
and shared state in the part that stays loaded, and a safety floor below where the area will stand. A walk-through
boundary needs both floors at once.

The kit does steps 5 and 6 and the checks below: `onDemandAreas` (`altspacevr-kit/features`;
[page package](../../docs/page-package.md), Areas loaded on demand). Give its `part(area)` to that area's `onDemand` in
`wireAreaScenery` or `wireAreaTravel`, and it loads before anyone is moved there and leaves once they have arrived
elsewhere, beside areas that are only switched. The loader it comes from loaded, checked and removed areas in the app on a
Quest 3S with one player (measured on SDK 4.0.50). The kit's own passed in Play mode with one player and the files read from
disk: loading, visiting, removing, cancelling, a missing file, ten loads in a row, waiting switched off, a walk over 24
pieces that load ahead and leave behind, and a loose prop on the landing, which the floor check looks past.
*Needs an app test:* the kit's own in the app and on a headset, and its join with those two, tested in simulated rooms only.
The floor check can't tell a trigger from a solid floor, so check that collider in the Editor.

1. **Find what holds the player up.** Trace the spawn to its zone, the section that owns the collider under it
   and the neighbours needed along the route. A section every zone loads may supply scenery but no floor. Check
   shared lighting and references too. A missing mesh leaves support unknown; a static hit is only a candidate.
2. **Group by what can leave together.** With content the creator has rights to use, keep one host scene and
   make each removable group a self-contained prefab, not a set of raw streamed scenes. Check the host as a
   World and the scene-free prefab bundle as a Kit against the installed SDK's [bundle rules][bundle-rules].
   If validation stops at the layout, a zero scene count doesn't prove there were no scenes.
3. Package one prefab for both platforms with a
   [snippet bundle](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/encrypted-bundles.md).
   With an older plain bundle, choose the right build for the device and check which
   [prefab path comes first][prefab-selection]. Test each platform separately.
4. Give each area a unique ID, revision, approved asset address, pose, required neighbours, landing marker,
   expected floor and return point. Keep any permanent areas separate from the one being swapped. The marker, the floor and
   **every object above them, the prefab's root too,** need a BS Object Id: the page finds them by walking up their parents,
   so one gap hides a prefab that loaded well.
5. On selection set the name, title, asset and pose on a fresh
   [`bs-snippet`](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/snippets.md#runtime-behaviour)
   before appending it. Leave off the script. Keep that exact element and a new request ID, even on a return
   to the same address. Combine repeated presses for the same pending choice. Ignore stale replies and remove
   the cancelled request's own element, never the new one.
6. The address is read at each load, so one place can come in versions (a season, a quality level) with no change to
   the scene. Take the old version out before the new one comes in.
7. **Let it wait switched off** when the player is told of the area before they go (a doorway with a "Travel" button): load it, `standBy`,
   and `wake` it under a closed view just before the move. Waiting costs memory but no drawing. In Play mode with one player none
   of a waiting area's 54 visible parts were drawn, and editor texture memory read 689 MB before, 801 while it waited and 689 once it was
   gone (measured on SDK 4.0.50, with the loader the kit's comes from). Remove it when the player picks another place, walks away or
   takes too long. *Needs an app test:* what it saves on a headset.

Contents: [Host the files](#host-the-files), [When can the player cross?](#when-can-the-player-cross), [How heavy may an area be?](#how-heavy-may-an-area-be), [Try to break it](#try-to-break-it).

## Host the files

- The Builder makes the bundle but doesn't host it
  ([Encrypted Bundles, Hosting](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/encrypted-bundles.md#hosting)): put it at an https
  address of your own that ends in `.bee`.
- **The host must answer range requests.** The app reads a bundle in parts and refuses a host that sends the whole file
  instead with "Host must support HTTP range requests (206)" (seen on SDK 4.0.50). Check before you build on a host:
  `curl -s -o /dev/null -w "%{http_code}" -H "Range: bytes=0-99" <address>` must print 206, not 200.
- Cloudflare's own serving of a Worker's files is known to answer 200 (not tried here). Copy the kit's `template/area-files/` from its repository at the pinned tag:
  a small Worker that answers the ranges, tried in the app with small files and one player. Its README says how to set it up and what limits it.
- The SDK's web server in Play mode answered 200 as well (measured on SDK 4.0.50): there, load from the real host or
  read the file from disk.
- Putting a file online is publishing it: ask the creator first.

## When can the player cross?

- Record the element being added, any **mounted** or **100%** signal and the prefab appearing separately. The element's
  [`data-bs-state`](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/snippets.md#authoring-a-snippet)
  settles only one case: `failed` or `skipped` means the room isn't coming. A file that is missing or broken doesn't set
  `failed`, and `mounted` can appear without the prefab (read in SDK 4.0.50's page runtime).
  Treat **`isLoaded`** as a cue to inspect, never permission to travel: a failed request
  can set the [completion flag][completion] too. An [event carrying only an ID][loaded-event] can't tell success
  from failure. Check errors and what the installed
  [snippet runtime](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/snippets.md#runtime-behaviour) actually reports.
- **Ready** needs one active prefab for this request and revision, with its own unique marker. From just above
  the landing, sample the centre and edges. Match the first solid hit to the expected floor on this instance,
  checking position, normal and support across the player's footprint. Check body and head clearance at the
  landing and along the exit. A [scene query](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
  gives a hit ID, point and normal. Aim it only at [layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md) players stand on and never pick things up from,
  or another player or a dropped prop on the landing hides a good floor; put the floor on one of those. Check the collider itself too: is it enabled, solid rather than a trigger,
  and on a layer the player stands on? Inspect the prefab in the Editor, then verify the hit belongs to
  that floor on the live instance. If you can't tell, keep the player on the near side.
- Keep the entrance shut on failure, a duplicate marker, missing evidence or a stalled load. Offer Retry or
  Return on safe ground. A local choice isn't shared: for a group agree on area and revision, then check each
  player's landing independently, including a late joiner. A [travel decision](../make-scene-transitions/SKILL.md)
  doesn't prove the destination is ready on that device.
- **After entry**, check what actually supports the player. Before a swap, get them out of any seat, bring them
  back and verify they're grounded on the persistent floor. Only then detach handlers and remove that area's
  element. Check the native root, colliders and listeners are gone and the host remains.
  In Play mode the page's own object table kept 3 small entries for each removed area over 23 loads: compare names under this
  request's object, not the table's length.
- What players hold or sit on that belongs to the area goes with it. Keep seats, vehicles and everything that can be
  held or is synced in the part that stays loaded.
- With `wireAreaTravel` everyone's spawn point follows the room's area, so each page loads that area even while its player
  stands elsewhere: plan memory for two areas at once.

## How heavy may an area be?

Measured in the app on one Quest 3S, one player, nobody else in the room (measured on SDK 4.0.50):

- **Memory comes back.** With areas of about 100 MB of textures each, graphics memory read 1,069 MB before, 1,176 and 1,169 with one
  loaded, and 1,069 after 20 loads and removals. In a later run of four heavier areas 16 MB was still held a minute after
  the last removal, so watch it over a long session (measured on SDK 4.0.50).
- **Loading barely shows.** 72 fps held, the longest hitch 2 late frames in a row (28 ms). Files of about 2 MB took 1.0 to 1.5 s with
  their download, then about 0.5 s for a removal and a load together (measured on SDK 4.0.50).
- **Triangles cost GPU time.** Same materials, 130 draw calls, a frame of 13.9 ms:

  | Triangles in view | GPU time at 640 MHz | Lowest fps |
  | --- | --- | --- |
  | 250,000 | 4.1 ms | 72 |
  | 500,000 (2 s only) | 6.4 ms | 72 |
  | 750,000 | 8.0 ms | 71 |
  | 1,000,000 | 10.5 ms | 70 |

**A starting plan, not a measurement:** about 300,000 triangles in view, 500,000 at most. It assumes avatars need about half of
the frame, which nobody has measured here, and the budget in the SDK's
[performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md) page counts all the assets a world holds, not what is in view. Measure your own
area on the headset ([measure-performance](../measure-performance/SKILL.md)).

*Needs an app test:* two players and a late joiner, voices and synced objects in a loaded area; held things, seats and
vehicles when one is removed; baked light, reflection probes and occlusion inside a bundle; a stalled load, and a failed or
cancelled one; walking through a door as the area loads; long sessions, a warm headset, and any headset but the Quest 3S.

## Try to break it

1. Load, visit, return, remove and reload. Expect a fresh instance, not a second copy. Compare object and
   listener counts. Try a missing asset, marker or floor, a trigger-only landing, the wrong floor below and
   a blocked exit. None should let a player through, even on a loaded signal.
2. Switch A to B to A, delaying the first A. It must not unlock the second A. On two clients, try different
   choices and stall one download. Check memory and frame times on the target device separately.

**Windows Editor example** (measured on SDK 4.0.48): raw scene bundles failed offline validation. Rebuilt static
sections kept the spawn's supporting neighbour in the host. The page loaded one removable prefab twice with a
verified removal between loads. On the second load, probes checked the landing before entry and the player's
actual support was checked there and back. A door was held open for the route probes. Those samples didn't test
door controls or a continuous walk. Reading the exported host back was a separate check, not an app, VR or
multiplayer test.

- If Play mode starts at the origin, trace when the scene replaces its settings. In that run the page registered
  the authored spawn with [`Scene.SetSpawnPoint`](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md#one-setting-the-spawn-point-the-sky)
  before [`unity-loaded`](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-events.md).
  Check the order in the installed SDK, not a delay. Check whether `SettingsLocked` prevents changing the spawn.
  Verify [spawn and respawn](../publish-a-world/SKILL.md) in the app.
- If the page stalls in batch mode, repeat in a graphical Editor with Game view active. In this test the
  embedded page runtime (Ora) needed it for
  [`WaitForEndOfFrame`](https://docs.unity3d.com/ScriptReference/WaitForEndOfFrame.html).

Source examples: [bundle checks][bundle-rules], [prefab selection][prefab-selection],
[component completion][completion] and [the page event][loaded-event]. Compare with the installed version.

[bundle-rules]: https://github.com/SideQuestVR/CreatorSDK/blob/dbde0716a4f0ce7a499a189c1c8d2e50abab6d23/Runtime/Scripts/Security/BundleCheck/BundleCheckResult.cs#L332-L337
[prefab-selection]: https://github.com/SideQuestVR/CreatorSDK/blob/dbde0716a4f0ce7a499a189c1c8d2e50abab6d23/Runtime/Scripts/Scene/Components/BSKitItem.cs#L36-L79
[completion]: https://github.com/SideQuestVR/CreatorSDK/blob/dbde0716a4f0ce7a499a189c1c8d2e50abab6d23/Runtime/Scripts/Scene/BSComponent/BSComponentBase.cs#L60-L70
[loaded-event]: https://github.com/SideQuestVR/CreatorSDK/blob/dbde0716a4f0ce7a499a189c1c8d2e50abab6d23/Runtime/Scripts/Scene/BSScene.cs#L2058-L2087
