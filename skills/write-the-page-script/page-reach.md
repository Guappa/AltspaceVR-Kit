# What the world's page can reach

- The world page is a full Chromium page (SDK `Docs/browser/overview.md`): `fetch`, WebSockets, any library or WASM,
  a backend of your own. It never holds a secret; anything with a key goes through a server, which can trust the
  owner through a role token.
- Its pixels show on any material whose texture is `asset_browser_world` (1024x768, resized only from Visual
  Scripting): a canvas map or stat screen drawn from state the page already has costs one texture. `BS.Browser`
  puts any URL on a clickable panel with its sound and messages both ways; each is a whole browser, so a few at most.
- A link to a web page outside the world (a support page, the world's own altvr.app page) is a scene object, not a
  page panel, so it shows as the world loads: a picture on an unlit cut-out quad over a collider on the UI layer,
  with a graph of On Click into Menu Browser Open URL (`BSScene.OpenPage`). The app shows the player a dialog first
  and drops asks made while loading, while another dialog is open, or after three refusals, so only a press asks.
  A page panel beside it gets a largest size that stops short of it, and the panel's fit check runs at that size.
  SDK Play mode refuses the call (`A world called !op!`), so the page itself opens only in the app. A platform group,
  world or event opens in the app's own panel (join, bookmark or follow in one press): `scene.OpenGroup`, `OpenWorld` or
  `OpenEvent` or their graph nodes, from that press, ids from the altvr.app address, after checking the call exists ([showing a group, world or event](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md)).
- A panel in a desktop browser can steer the game only through a carrier into the room: a local bridge (the owner's
  page connects out to a socket on the owner's PC; the owner check comes for free, but whether the app's browser lets
  a world page reach 127.0.0.1 is unverified) or a cloud relay (the host page connects to a server; commands carry a
  signature the page checks with a public key, since the host is any player's client). The app's own MCP endpoint
  only plays as a person and can't run a world's script.
- Self-hosting a world's files (altvr.app "Host it yourself") could let page fixes ship by a push; try it on a scratch world first, as it is untested here.
