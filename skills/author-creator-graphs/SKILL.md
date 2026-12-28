---
name: author-creator-graphs
description: "Use when asked to build, debug or profile a Unity Visual Scripting graph: a button affects the wrong object, an event never fires, a node is unresolved or a port is missing. Also when many graphs together cost frame time: let graphs rest while no player is near. Trace control and values on the right instance."
metadata:
  category: "interaction"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Author a Creator graph

Start with a test. Both exhibit captions are hidden. Pressing the west button shows its caption once;
pressing again hides it. The east caption stays hidden. If the west reference is missing, neither should
change. Decide whether another visitor should see the change.

## Find the right graph

1. Check the project and its [installed SDK](../stay-current-with-the-sdk/SKILL.md). Compare the resolved
   package and revision, when known, with the source of any node catalogue. Read the matching
   [Visual Scripting reference](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
   before choosing a node. Use the Inspector and graph editor directly, or a
   [bridge](../drive-unity-with-mcp/SKILL.md) pointed at that same project.
2. Follow the actual input to its listener and open the graph from that
   [Script Machine](https://docs.unity3d.com/Packages/com.unity.visualscripting@1.9/manual/vs-graph-machine-types.html).
   Note the scene or prefab, object, component slot and enabled state. Distinguish same-named siblings
   by reference. For an embedded graph record the owning component; for a graph asset find its path
   and other users. For repeated objects share the graph and bind each target per instance. If only west
   fails, compare its overrides with east before changing shared logic.
3. In Edit mode select just the machine's GameObject in the Hierarchy. Run **Inspect Selected Script Graphs**
   under **Tools/AltspaceVR-Kit**. In the Console match the machine and source in the overview. Use
   **Script Graph Pages** to step through the details to **End of report**. Match each connection's unit
   IDs and port keys to the detail rows. If paging restarts at the overview, discard the earlier pages:
   even identical counts can hide changed wiring. In an editor integration read all pages from
   `SelectedGraphInspector.ReadPages` together; `Describe` returns only the first.
4. The report covers loaded root graphs on the selection only. Inspect children, nested graphs, defaults
   and bindings separately in the editor. An unavailable graph is not an empty graph. If the command is
   absent, follow the same connections in the graph editor. Without editor access, mark unseen parts
   unknown and name the first check still needed.

## Trace a press

- **No hit or wrong hit:** follow the [Play mode raycast check](../test-in-play-mode/SKILL.md) with the
  actual mouse or controller ray. Compare the origin, direction, mask and trigger handling with a working
  press. Check for a nearer panel and the collider's [layer](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
  before changing wires. A click sent directly to an object bypasses picking it.
- **Right hit, no event:** distinguish rejection at the pointer range check from a dispatched
  [click](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md).
  For a rejection repeat from closer. For a dispatch compare the hit object's ID with the listener's
  target, especially on a child collider. Count events on west and east before tracing the effect.
- **Seat warning:** distinguish click-to-sit from scripted boarding using the
  [seat checks](../make-grabbables-and-seats/SKILL.md). For scripted entry, trace the grant to the
  selected [seat](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md)
  and the exit to that same instance. A denied request must reach neither action. Don't wire a direct
  click around the permission check.

## Wire one path

1. Follow [the event](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)
   to its receiver. Match target, filters and ordered arguments. Trace control forwards through each
   branch, including early exits. Check every event that can reach a wait, then verify the target and
   permission again when it resumes.
2. Trace values backwards from the effect and decision. For west, guard the missing reference before the
   first read, read that caption's visibility and write the opposite to the same caption. Check which
   values are read on demand and which must be assigned first on every route.
3. Use the [wiring checks](wiring-checks.md) for incomplete port metadata, subgraphs and repeated work.
   If a unit itself is undefined, stop before saving. Check compile errors and the defining package on
   an isolated copy. Don't substitute a node by display name.

## Many graphs in one world

Every graph with a per-frame event runs on every player's device, near or not. Once a world has dozens, let each rest while nobody
needs it: [resting-graphs.md](resting-graphs.md).

## Change and verify

- Keep a baseline of the owner, bindings and affected connections. Check the copy doesn't still point to
  the original asset before editing shared logic. Change just the binding or wire in the editor; if a tool
  can only replace the graph, give the manual step. Never patch serialized graphs or IDs.
- Compare before saving and after reopening. A binding fix should leave the wires intact. For a rewire,
  account for each removed and added connection. Stop on an unexpected change or unrelated unsaved work;
  undo only your isolated edit. Check the saved graph against the SDK's
  [build validation](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md#build-validation).
- In [Play mode](../test-in-play-mode/SKILL.md) press west twice, then east. Observe both captions after
  each press. Try a missing reference on a copy. Check [another player's view](../test-multiplayer-locally/SKILL.md)
  and late joins for shared effects. Report [device input](../test-in-the-app/SKILL.md) separately from
  simulated input, editor checks and build results.

## SDK docs

- [visual-scripting/overview.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
- [visual-scripting/triggers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/triggers.md)
- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [building-in-unity/seats.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md)
