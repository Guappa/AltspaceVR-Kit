# Keys and buttons the app already uses

The app acts on its own keys and buttons in every world. Binding one doesn't take it over: one press then does the
world's action and the app's. No list of them is complete, so check the one you want in the app before building on it.

## Check a key or button in the app

Ask the creator to do this, as it takes a minute and needs the real app; Play mode doesn't show every use.

1. Go to a world that binds nothing itself, so whatever happens is the app's doing.
2. Tap the key or button, then hold it, in each state your players will be in when they press it: standing, walking,
   crouched, sitting in a seat, and holding an object. Some keys act in one state only: on desktop X does nothing until C
   has crouched the player, then stands them back up.
3. Watch for movement, a menu, the microphone icon and anything the hands or body do.
4. Do it on desktop for a key, and in a headset for a controller button.
5. Look through the app's Controls settings for shortcuts that are switched off. Another player may have them on.

Write down what was pressed, in which states, on which date. Check again after an app update or when a player reports
that a press does two things.

## Known ones, to rule out first

- Desktop: [testing in Play mode](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md),
  Moving around and Clicking, grabbing and typing. `APP_DESKTOP_KEYS` (`altspacevr-kit/features`) holds that list plus M,
  which mutes, J and L, which sway the hips, and F, which drops a player into free fall once they turn on Free Fall
  Shortcut in the Controls settings.
  A key missing from it isn't proven free.
- VR controllers: [the agent's tools](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/mcp-tools.md), under
  `press`. That page gives every face button on both controllers a use.
- What a page can block: [scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md),
  Input Blocking. A block stops only the app's use, and the page still hears the press.

## Picking one

1. Start with what needs no button of its own: something in the world to click or grab, or the trigger of the object the
   player holds ([Held Events](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md#heldevents)).
2. For an action on every device, read `GRAB_ACTION` and `TRIGGER_ACTION`
   ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md), Which device
   sends what). They are the player's own grab and trigger, so act only while it makes sense, such as near the thing.
3. On desktop, take a key that passed the check above. `watchControls` and `wireMounts` refuse a scheme on a key in
   `APP_DESKTOP_KEYS`; a key read straight from `key-press` or in a graph isn't refused.
4. In VR, take a button whose app use the page can block, and block it only while the world needs it: the player loses
   that use meanwhile.
5. Name the button on the board or hint beside the thing.
