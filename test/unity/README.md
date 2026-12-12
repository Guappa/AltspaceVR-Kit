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
Run `GraphInspectionProbe.CheckDenseConnections` to verify every endpoint when both the control and value connection lists span pages.
