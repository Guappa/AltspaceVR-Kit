# Read-only graph inspection check

Use a **disposable** Unity project with the Creator SDK and the Kit editor package installed.
Copy `GraphInspectionProbe.cs` to `Assets/Editor/` and create an empty `.kit-inspector-test` file at the project root.

1. Run Unity with `-batchmode -nographics -quit -projectPath <fixture> -executeMethod GraphInspectionProbe.Seed`. This creates a new fixture scene and a shared graph asset; it refuses to overwrite either.
2. Record hashes for every file under `Assets`, `Packages` and `ProjectSettings` after the editor exits.
3. Relaunch with `-executeMethod GraphInspectionProbe.Check` and the same batch flags. Expect exit code zero and `KIT_INSPECTOR_CHECK_PASSED` in the Editor log.
4. Repeat in another fresh Editor process. Compare the source file list and hashes with step 2. Nothing should have been added, removed or changed.

This checks Editor graph structure and preservation, not gameplay or multiplayer behavior.

For paging, run `GraphInspectionProbe.SeedLarge` once after `Seed`, then `GraphInspectionProbe.CheckLarge`
and `GraphInspectionProbe.CheckManyMachines` in fresh batch Editors with the same project and flags.
The first creates a separate scene copy with a 203-unit embedded graph and a second, shared graph.
The checks cover complete, bounded detail pages and a machine overview that itself spans multiple pages.
`CheckManyMachines` also changes the machine order on an unsaved object while keeping its overview identical,
then removes a machine. Next and Previous must restart at the current overview after each change and
advance to the correct remaining wiring on the next click.
Run `GraphInspectionProbe.CheckDenseConnections` to verify every endpoint when both the control and value connection lists span pages.

# Graph checks

One probe for each of these graphs the kit builds: `HoldGraphProbe`, `MovingPartsProbe`, `FollowersProbe`,
`BotsProbe`, `RoomReflectionsProbe`, `WardrobeProbe` and `EnvironmentGraphProbe`.
In the same kind of disposable project, copy `GraphProbe.cs` and the probes to `Assets/` and create an empty
`.kit-graph-test` file at the project root. For each, run Unity with `-batchmode -nographics -projectPath <fixture>
-executeMethod <probe>.Run`, without `-quit`: it builds the graph in a new scene, enters Play mode, plays the events the
app would send with the SDK's own Play mode space state, and leaves with exit code zero and `GRAPH_CHECK_PASSED` in the
log, or one with `GRAPH_CHECK_FAILED` and the step that failed. They check a graph's own timing and movement, not a
headset, the app, the page or two real players.

# Switched areas trial

`AreaSceneryProbe` builds two heavy areas 300 m apart, and `areaSceneryPage.ts` runs the kit's area travel between them in Play
mode. In the same kind of disposable project with an empty `.kit-graph-test` file at its root, copy the three `AreaScenery*.cs` files to
`Assets/` and `template/WebRoot/index.html` to `Assets/WebRoot/`, then from the kit's root bundle the page:
`npx esbuild test/unity/areaSceneryPage.ts --bundle --outfile=<fixture>/Assets/WebRoot/script.js`. Run Unity with `-batchmode -projectPath
<fixture> -executeMethod AreaSceneryProbe.Run`, without `-quit` or `-nographics`. The log's `[AREA]` lines give the frame each area
switched in, when the player moved, and each step's frame time and memory (1 everything on, 2 one area on). It ends with
`[AREA] DONE`. A batch editor draws to a texture only, so the times hold the processor's work, not a headset's.
