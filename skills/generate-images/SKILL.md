---
name: generate-images
description: "Use when a creator wants a picture made by an AI image tool: a world's card and header images, a logo or sign, a poster or painting, a texture, concept art, or an edit of a generated picture. Runs whichever tool the creator already has from the command line (Codex, Antigravity, Grok Build, an image API) and covers what each costs, prompts and reference screenshots, transparent backgrounds, adding the name as its own layer, and checking the result. Asked as: generate an image, make a thumbnail for my world, have Codex or Antigravity draw it."
metadata:
  category: "models"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Generate images

For 3D models see [generate-models](../generate-models/SKILL.md); for a real picture of the world, a screenshot is
truer than a generated one.

## Choose the tool with the creator

1. If the agent already has an image tool of its own, offer that first: nothing to install.
2. Otherwise check which commands below are installed, ask which subscriptions the creator has, and let them pick. No
   tool here is required, and any other image tool that writes a file fits the same steps.
3. Say what the run draws on before it starts: a plan's allowance or money per picture. Agree on the number of pictures
   and retries, and ask again before going past it.

| Tool | How to ask | Draws on | Provider's guide |
| --- | --- | --- | --- |
| Codex CLI | `codex exec`, below | The creator's ChatGPT plan, and pictures use its allowance faster than text; the API's price when signed in with a key | [Image generation](https://learn.chatgpt.com/docs/image-generation), [sign-in](https://learn.chatgpt.com/docs/auth) |
| Antigravity CLI | `agy -p "<prompt>"`, run in the picture's folder; the agent has an image tool | The creator's Antigravity plan | [Headless mode](https://antigravity.google/docs/cli/headless/), [models](https://antigravity.google/docs/models/), [plans](https://antigravity.google/docs/plans/) |
| Grok Build | `/imagine <prompt>` in a session; the command shows only where the account has it | The creator's account; its guide doesn't say how pictures count | [Commands](https://docs.grok.com/build/modes-and-commands) |
| Gemini API CLI | `gemini-api image "<prompt>" --aspect-ratio 16:9 --out card.png`, `-i` for a reference picture | Money per picture, on an API key | [CLI](https://ai.google.dev/gemini-api/docs/cli), [prices](https://ai.google.dev/gemini-api/docs/pricing) |
| OpenAI API | Its image endpoint | Money per picture, on an API key | [Image generation](https://developers.openai.com/api/docs/guides/image-generation) |
| MCP for Unity | Its image tool, straight into the open project | Money, on the image provider's key held by the bridge ([test-in-play-mode](../test-in-play-mode/SKILL.md) names them) | [MCP for Unity](https://github.com/CoplayDev/unity-mcp) |

- The Codex steps come from finished work. The other rows come from the providers' guides: make one picture with the
  chosen tool and look at it before planning a batch, and read the guide when a command has changed.
- Sign-in happens in the provider's own window and keys follow the ground rules in
  [set-up-creation-services](../set-up-creation-services/SKILL.md): never in the chat, never in the repo.
- Reference pictures are uploaded to the provider. Ask before sending a photo of a person or anything private, and
  don't send bought artwork whose licence forbids it. Check the provider's terms if the picture will be sold.

## Run it from an agent

- Work in a git-ignored folder of its own, outside `Assets/`, holding the prompt file and copies of the reference
  pictures. Only the finished picture moves into the world.
- Codex, with the prompt read from a file so no shell mangles its quotes:

  ```sh
  codex exec -C <picture folder> --skip-git-repo-check -s workspace-write -i reference-1.png -i reference-2.png -o last.txt - < prompt.txt
  ```

  PowerShell has no `<`: use `Get-Content prompt.txt -Raw | codex exec ... -`.
- Open the prompt with the limits of the job: use the image tool, save PNG files under these names in this folder,
  picture work only, no code, no git, nothing outside the folder. A coding agent otherwise starts on the project.
- Turn off tools the job doesn't need for that run, above all Unity and computer control.
- Antigravity's headless mode refuses an action it can't ask about, carries on and still reports success. Allow only
  what saving the file needs, by its permission rules, rather than skipping all permissions.
- With any tool, success is the file: check that it exists, opens and has the expected size. Never trust the exit code
  or the agent's closing message.

## Write the prompt

- Attach current screenshots of the world and say what each one is for (the room's layout, the building's shape only,
  colours only). Without them the tool invents a different place.
- List what must stay (architecture, materials, layout) and what must not appear (extra rooms, people, vehicles, text,
  logos, watermarks). Give exact counts for anything countable.
- Give each picture its file name, shape and smallest size, and where the eye should go.
- Ask the tool to look at its own result and redo a wrong one, with a limit on tries.
- To change one thing, edit the accepted picture ("remove the ball, keep everything else as it is") rather than
  generating again: a new run changes everything. Compare the edit with the original, since other details can shift.

## Card and header images

- The world's listing pictures are set on altvr.app, not in Unity or the page
  ([publishing](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)). Look at the
  upload form for the shapes it wants now; where it names none, a 16:9 card and a 21:9 header are a workable start.
- Generate slightly large and crop to the exact shape; tools return sizes a few pixels off. Never stretch.
- Keep the world's name out of the generated scene and add it as a separate layer: the same logo sits on both pictures,
  is always spelled right, and a new name costs no new scene. Tell the prompt where the logo will sit and how big, so
  nothing important lands under it.
- Draw the logo in code or an image editor, or generate it alone with the exact words quoted, then check it letter by
  letter. Keep the pictures without the logo, and the logo by itself, beside the finished ones.
- Shrink the result to the size of a list thumbnail and read the name there.
- Tell the creator where the picture shows more than the world has. Players who come for something in the card look for it.

## Transparent backgrounds

- Ask for a transparent background and a PNG, with no backdrop or shadow, then check the file: it has an alpha channel,
  some pixels are fully clear, and the edges look clean over both a dark and a light colour. A drawn checkerboard
  isn't transparency.
- When the tool can't do it, ask for the subject whole on flat magenta with no shadow, glow or magenta in the subject,
  and remove the colour afterwards. The background comes back slightly off pure magenta, so don't match one exact
  colour: per pixel, the spill is the smaller of red and blue, minus green. Lower the alpha by the spill, take it out
  of red and blue, trim the edge by a pixel and crop to what's left. Purple or pink subjects need a green background
  instead, where the spill is green minus the larger of red and blue.

## Pictures that go into the world

- A texture that repeats: ask for even light, no shadows and no single feature that stands out, then lay it out
  two by two and look at the joins and at repeating blotches before using it. A request for a seamless texture is no guarantee of one.
- Size and compression are in [optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md), settings for
  signs with text in [import-assets](../import-assets/SKILL.md).
- Look at it in the scene, at the distance players see it from, before calling it done.
- Commit the finished picture with its prompt, so a later one can match it.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)
