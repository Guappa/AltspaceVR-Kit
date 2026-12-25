---
name: set-up-creation-services
description: "Use when a creator starts out or a task needs a service the agent can't reach yet: Unity editor control, a Blender MCP server, generated sound (ElevenLabs), generated 3D models (Tripo) or generated images. Says what the kit needs from each, where the provider's own setup guide is, and how to check the service answers. Also when the agent can't reach one of them."
metadata:
  category: "start"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Set up creation services

Every service here is optional and belongs to its provider, whose setup changes often. So the kit never writes out a
provider's steps. For each one the creator wants:

1. Ask whether they want to use it, and whether they already have an account or subscription.
2. Look up the provider's current setup guide (linked below as a starting point; search for it if the link has moved)
   and the agent's own documentation for adding an MCP server, and follow those.
3. Give the kit what it reads (the environment variable names below), then run the check below before moving on.

## Ground rules

- A key is a password. The creator pastes it into their own terminal or the provider's sign-in page; the agent never
  writes it into a file in the repo, a commit, a chat log or a config that gets committed. A committed MCP config holds
  only references to environment variables, never a value.
- Where a provider offers a hosted MCP server with browser sign-in, prefer it to a stored key.
- A key the kit's own tools read is a user environment variable, set once so every new terminal sees it (on Windows
  `[Environment]::SetEnvironmentVariable('NAME', 'value', 'User')`; on macOS and Linux an `export` line in the shell's
  startup file). Restart the terminal and the agent afterwards: a running process keeps the environment it started with.

## The services

| Service | What the kit uses it for | Provider's guide | What the kit needs | Check |
| --- | --- | --- | --- | --- |
| MCP for Unity (CoplayDev) | The agent reads and edits the open scene, runs editor code, takes screenshots, runs the checklist ([drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md)); set up by itself for most agents | github.com/CoplayDev/unity-mcp | Installed in the world's Unity project, pinned to a release tag, and registered with the agent | The agent lists the open scene's root objects |
| Creator Works MCP | Unity scene inspection and authoring, Creator SDK reference lookup and Visual Scripting tools. Not a substitute for CoplayDev's arbitrary editor C# calls ([drive-unity-with-mcp](../drive-unity-with-mcp/SKILL.md)) | [Creator Works MCP README](https://github.com/BOBWORKS-XR/CREATOR-WORKS-UNITY-MCP#readme) | The bridge is installed for the world's project and registered with the agent | The bridge reports the intended project and the agent reads its open scene |
| Blender MCP (optional) | Inspecting a model, or guided modelling with the agent watching, captured in the model's script afterwards; the scripted pipeline needs only Blender itself ([use-the-blender-pipeline](../use-the-blender-pipeline/SKILL.md)) | Blender Lab's official MCP server (blender.org, Blender 5.1 or newer), or the community MCP for Blender (github.com/ahujasid/blender-mcp; check its security advisories) | Registered with the agent | The agent lists the open Blender scene's objects |
| ElevenLabs | Sound effects, music and voices through the kit's `tools/sound.py` ([make-sounds](../make-sounds/SKILL.md)); a hosted MCP server is useful for browsing voices | elevenlabs.io/docs | `ELEVENLABS_API_KEY` for `sound.py` | `python <kit>/tools/sound.py voices` lists the account's voices |
| Tripo | 3D models from text or images, segmentation, rigging ([generate-models](../generate-models/SKILL.md)) | tripo3d.ai (its MCP page) | Its MCP server registered with the agent | The agent lists the account's models |
| An image tool the creator already has (Codex, Antigravity, an image API) | Card and header images, logos, posters, textures, concept art | Listed per tool in [generate-images](../generate-images/SKILL.md) | The command installed and signed in, or the provider's key in the environment variable its guide names | One small test picture arrives as a file that opens |

A provider's plan limits (credits, commercial use) are the creator's to check before a big batch; ask, don't assume.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [getting-started/installation.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/installation.md)
