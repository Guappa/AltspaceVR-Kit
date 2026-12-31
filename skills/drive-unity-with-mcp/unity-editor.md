# Working with the Unity editor

- **Headless Unity** runs only on a disposable copy of the project, never the one open in the editor. It needs Unity Hub
  running and signed in, or it exits with 198 ("No valid Unity Editor license"). The first import of a project takes
  several minutes; run it in the background.
- **The interactive editor is started by the user** (Hub or shortcut), never from the agent's shell: an editor launched
  there can't bake ([light-a-world](../light-a-world/baking.md), Settings live in code, has the diagnosis).
- **Setup checklist**: `BS.SDKEditor.Setup.ProjectSetup.FixAll()` / `.Evaluate(check)` are public, so they run from
  `execute_code` in the open editor, or headless from a throwaway editor script via `-executeMethod` on a disposable copy.
- **Build checklist from code** ([publish-a-world](../publish-a-world/SKILL.md) links the SDK checklist): run it after any scene
  change instead of waiting for the Builder.
- **Edit the scene only outside Play mode**: changes made while playing are thrown away on stop.
- **A Play test an agent drives stalls while the editor is in the background** (the creator is in another window), so
  set `Application.runInBackground = true` before entering Play mode, and put it back after.
- **A graph built from code passes the editor's checks yet can still fail in the app**: the editor doesn't check that
  every node and event the graph uses runs on the object it ships on, so test a code-built graph in the app before
  calling it done.
- **A graph built from code loses some constants when it loads**: a multi-input node (Create List, Merge Lists,
  Minimum) holds ten inputs at the most, and more throw an index error at build, so split long lists and merge them.
  Its ports, and any port Visual Scripting defines without a default (Set Variable's input, a comparison's first
  input), lose a default set from code when the graph is loaded, so the node throws a missing-input error every frame
  or a list silently holds nulls. Feed those constants from an Invoke node (`Mathf.Min(x, cap)`,
  `String.Concat(text, "")`), whose parameters keep their defaults; ports the SDK's own nodes define keep theirs. A Get
  Variable node's output is typed as object, so give a method node it feeds its parameter types explicitly.
- **No MCP? Let the editor run what you write**: an `[InitializeOnLoad]` builder that rebuilds its prefab when its
  version number goes up runs on the next compile, and an editor script that polls for a request file (every few
  seconds, no focus needed) can refresh the asset database and render the prefab with `PreviewRenderUtility` to PNGs
  plus a short report, so an agent checks a change without the creator. Never let anything throw between
  `BeginStaticPreview` and `EndStaticPreview`: an exception there crashed the editor. Do the work inside the poll
  itself: `EditorApplication.delayCall` doesn't run while the editor is in the background.
- **Test an object's physics and graph without Play mode**: simulate throws in a preview scene with its own physics
  (`PhysicsScene.Simulate`) and log heights and speeds to a file, with the Rigidbody on a parent as the app leaves it, and
  run a graph's steps in edit mode (`machine.InstantiateNest()`, then `Flow.New(reference).Run(port)`). It finds broken
  steps and bad numbers; how it feels still needs the app.
- **Revert what the open editor has loaded only through the editor, or with it closed**: a `git checkout` of the occlusion
  data, a scene or imported assets makes Unity reload them on its next refresh, mid-frame, and occlusion data swapped
  under a drawing Scene view crashes the editor natively (the crash log's stack: `StackAllocator::TryDeallocate` under
  `RendererScene::InitializeUmbra`). Of a Builder build's side effects, the `isReadable` flips in model `.meta` files
  are committed ([optimize-meshes-and-materials](../optimize-meshes-and-materials/textures-and-memory.md), Read/Write); rebaked
  occlusion data waits for the next time the editor is closed, or gets reimported from the editor.
- **Restart Unity after every Builder build**, as [publish-a-world](../publish-a-world/SKILL.md) explains.
- **First build compiles every shader variant** (one compiler per CPU thread, hours if the URP assets enable unused features).
  Switch off only what the world doesn't use, as a feature off in the project is gone from the world in the app too
  ([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md), Build times). It saturates the CPU: lower `UnityShaderCompiler`
  processes to BelowNormal and keep them off two cores while it runs. Later builds reuse `Library/ShaderCache`. A built
  `asset.world` is a few hundred MB.
- **The editor previews with the project's PC renderer**, not what Quest runs. SSAO in
  `Assets/Settings/PC_Renderer.asset` puts crawling grain in every concave corner on top of the baked AO. Taking it out
  also takes it from the world on Windows, where the app draws it
  ([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md), Build times), so ask the creator which look they want.
- **Screenshots** go to `Captures/` (git-ignored) via `output_folder`, never the default `Assets/Screenshots`. Baked lighting
  can be too dark to judge geometry; a temporary realtime point light with `HideFlags.DontSave` helps, removed afterwards.
- **Let Unity write a new model's `.meta`** ([import-assets](../import-assets/SKILL.md)).
- **Judge a material in the scene, not in `PreviewRenderUtility`**: the preview lights URP Simple Lit flat and shows no
  specular, so gloss on and off look the same. Instantiate the model beside a temporary camera rendering to a
  RenderTexture under the scene's sun, read it back, and destroy both without saving the scene.
