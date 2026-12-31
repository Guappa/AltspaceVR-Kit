# Scene objects, trigger zones and graphs

## Finding and watching objects

- Objects the page binds by role (buttons, seats, spawns, screens, sounds) come from the kit's scene export rather than
  paths and positions typed into the page. Mark each in Unity with GameObject > AltspaceVR-Kit > Mark for the page as,
  or `AltspaceVRKit.PageExport.SceneExport.Mark(transform, kind, name)` from a generator: an EditorOnly child named
  `PageExport:<kind>[:<name>]`, which the Builder leaves out of the world, so marking ships no script
  ([Tags](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/tags.md)). Then run Tools >
  AltspaceVR-Kit > Export scene objects to the page (or `SceneExport.Export()` through MCP's `execute_code`), which
  writes `page/src/sceneExport.ts` and refuses, writing nothing, an unsaved scene or one open beside another, a marked
  object without a BS Object Id on it and every parent, one switched off at load or EditorOnly, or a path or name two
  objects share. Save the scene and rerun it after every change, in the same commit. The page binds once at boot with
  `bindSceneExport(scene, sceneExport)`, which waits for the scene and every exported object to arrive, then `byKind("button")` and
  `one("Door")`; the world's test asserts `sceneExportProblems(sceneExport, namesTheWorldReadsFromData)` is empty.
- The SDK's object table hands every lookup of a name the same object, and the SDK keeps one transform watch per
  object, so a second `WatchTransform` replaces the first. Watch through the kit's `watchTransform`, which shares the
  one watch; its style rule fails a direct call.
- A click or pointer event reaches the page only on the object that holds the collider, and only if that object has a
  BS Object Id (the SDK takes the id from that object alone, never a parent). A control whose colliders sit on
  children (map looks, model parts) puts an id on each and listens on them (`childrenOf`); a pointer range component
  alone gives no id.
- Every page call into Unity (`SetActive`, `SetLocalPosition`) is a round trip. A look made of dozens of parts (a weapon's
  models, pips and aura) goes out as one `Promise.all`, never one awaited call per part, which takes the best part of a
  minute to show a single weapon.
- `GetComponent(BS.CT.Rigidbody)` needs a `BSRigidbody` on the object; `BS.CT.Light` needs `BSLight`. Property setters always
  send their value, so set only what changed.

## Animators

- For page-controlled animation, put a `BSObjectId` on the object with the enabled `Animator` and its controller.
  Find it with `await scene.Find(name)`, then get the handle with `await object.GetComponentAsync(BS.Unity.Animator)`.
  This is the asynchronous Unity component bridge, not `GetComponent(BS.CT...)`. Await its calls: `SetBool(name, value)`
  and `SetTrigger(name)` drive controller transitions; `Play(stateName, layer, normalizedTime)`, `CrossFade` and `SetSpeed`
  control states and playback directly. State names refer to controller states, not arbitrary imported clip names.
  One model holds all states. Check the kit's capability report: handles can be null, and calls need an enabled,
  initialized Animator, its controller and the right parameter name and type; keep the model active so it initializes
  before the page (objects switched off at load, [SKILL.md](SKILL.md)).
- The page sends changes in intent, such as whether a zone is occupied, rather than timing clip swaps; how the
  controller carries a change (durations, exits, reversals) is in
  [build-game-props-and-effects](../build-game-props-and-effects/SKILL.md), State changes.

## Trigger zones and page-made colliders

- A player's body, head, hands and feet all fire trigger zones; the event's
  `detail.tag` says which. A zone that means "standing here" ignores the hand tags, as the kit's presence does, so
  reaching in doesn't count.
- A trigger zone for the local player: a box trigger with BS Object Id and BS Collider Events, on a user layer ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)).
  Torso, head and each foot collider enter and leave on their own, so count contacts and treat the player as inside
  while any is. A player already standing in the zone entered before the page listened: switch the zone off and on to
  have them reported again. Every event names its player (`detail.user`), so check `isLocal` for a zone that reacts to
  the local player only, and count per player for one that reacts to anyone, clearing a departing player's contacts on
  `user-left`.
- The page can make its own colliders: `new BS.GameObject`, `SetLayer`, a `BoxCollider` (with `isTrigger` for a zone,
  solid on the UI layer for a clickable) and `ColliderEvents`. A page-made zone fires for the same parts as a
  scene-built one in the same place, within a few milliseconds of it, and a page-made clickable keeps the scene's
  pointer range, so a zone or a button needs no generator and no scene change. A page-made grab handle takes a
  distance pull, but a hand closing on it binds no joint while its body lacks a BS World Object, so anything carried in
  the hand stays scene-built until that is proven in the app. Renderers never come from the page, as anything drawn is built into the scene.
  The kit's `ARCHITECTURE.md` keeps the measured table of what a page can own.
- `zoneReports(names)` (sdk) retains each configured zone's latest inside/outside report until `listen(name, handler)`
  attaches, then replays it immediately. Each listener gets its own unsubscribe; dispose clears listeners and state.
  `installZoneReports(window, callbackName, names)` installs the same adapter for a graph callback and restores the
  previous descriptor on dispose, without overwriting a later replacement. Install it at page bootstrap before binding
  features. It buffers from installation onward, not before JavaScript exists: have the graph retain its contact count
  from scene load, then report a full inside state when the page sends ready. Use the existing local-contact rule above.
  Prefer Send Page Message into `reports.report`; legacy fixed callback names are configurable. Unknown names and
  malformed values are ignored, and duplicate reports do not fire twice
  ([graph messages](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)).

## Messages to and from graphs

- A graph tells the page with Send Page Message, cheap enough for every frame, rather than Inject BullSchript, and never
  builds code from text another player sent; the page calls graphs only after `unity-loaded`
  ([JavaScript and Graphs](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)).
  A notice for the local player is the app's toast, `scene.ShowToast` where the app has it (the kit's `watchJoins`).
- A page that changes a material per player sends a graph message (`scene.SendToVisualScripting`), since JavaScript
  reaches only a material's main colour. The data arrives as JSON text, and the app's graph checker refuses
  `JsonUtility` and `CultureInfo`, so such a graph never runs in the app: send a colour as `"#rrggbb"`, strip the
  quotes with `String.Replace` and parse with the SDK's Color: TryParseHtmlString node; parse a number with String To
  Float Invariant Culture (a decimal comma on a Swedish-locale machine breaks `float.Parse`). A script machine brings
  its own Variables component and its graph reads the first one on the object: write object variables into that one,
  never a second, and test that the holder has exactly one.
