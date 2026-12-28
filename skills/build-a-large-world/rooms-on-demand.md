# Load one area on demand

If the rooms are already in the scene, [switching off scenery](../make-scene-transitions/switched-areas.md)
leaves them loaded. Use an asset snippet when the page needs to bring a separate prefab in and remove it.
Start with a doorway the player can wait outside. Keep the spawn, its floor, return controls and shared state
in the part that stays loaded. A walk-through boundary needs both floors at once.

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
   expected floor and return point. Keep any permanent areas separate from the one being swapped.
5. On selection set the name, title, asset and pose on a fresh
   [`bs-snippet`](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/snippets.md#runtime-behaviour)
   before appending it. Leave off the script. Keep that exact element and a new request ID, even on a return
   to the same address. Combine repeated presses for the same pending choice. Ignore stale replies and remove
   the cancelled request's own element, never the new one.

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
  gives a hit ID, point and normal. Check the collider itself too: is it enabled, solid rather than a trigger,
  and on a layer the player stands on? Inspect the prefab in the Editor, then verify the hit belongs to
  that floor on the live instance. If you can't tell, keep the player on the near side.
- Keep the entrance shut on failure, a duplicate marker, missing evidence or a stalled load. Offer Retry or
  Return on safe ground. A local choice isn't shared: for a group agree on area and revision, then check each
  player's landing independently, including a late joiner. A [travel decision](../make-scene-transitions/SKILL.md)
  doesn't prove the destination is ready on that device.
- **After entry**, check what actually supports the player. Before a swap, get them out of any seat, bring them
  back and verify they're grounded on the persistent floor. Only then detach handlers and remove that area's
  element. Check the native root, colliders and listeners are gone and the host remains. Don't assume memory
  was reclaimed.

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
