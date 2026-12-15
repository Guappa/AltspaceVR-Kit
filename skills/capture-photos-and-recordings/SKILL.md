---
name: capture-photos-and-recordings
description: "Use when a world takes photos or recordings of players, offers a photo spot or photo booth, or shows players' photos on a wall, board or gallery (a photo board, a hall of fame): the SDK's photo and recording calls and its Photo Wall."
metadata:
  category: "interaction"
  sdk-checked: "4.0.46"
  sdk-checked-on: "2026-12-14"
---

# Capture photos and recordings

- **Photos:** a page takes a photo for a player from a camera placed in the world (a booth, a group-shot spot); it
  works only in the app, never in Play mode.
- **Recording:** a page starts and stops a recording on a player's own device, and can run a multi-camera show cut
  for everyone.
- **A wall of players' photos** (a photo board, a guest book, a hall of fame) is the SDK's Photo Wall component, used
  as it comes rather than built in the page
  ([Photo Wall](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md#photo-wall-bsphotowall)).
- Ask players before capturing them, and say in the world what a photo spot or recorder does.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [javascript-api/photos.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/photos.md)
- [javascript-api/recording.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/recording.md)
- [building-in-unity/easy-prefabs.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/easy-prefabs.md)
