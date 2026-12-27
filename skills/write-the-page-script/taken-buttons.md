# Keys and buttons the app already uses

The app acts on its own keys and buttons in every world. Binding one doesn't take it over: one press then does the
world's action and the app's.

## Which are taken

The SDK's pages are the first source, and the newest: desktop in
[testing in Play mode](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/testing-in-play-mode.md)
(Moving around; Clicking, grabbing and typing), VR in
[the agent's tools](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/mcp-tools.md) (`press`). They leave some
out. What is marked *files* below was read on 2026-12-27 from the installed app and the player package of SDK 4.0.50, and
not tried in the running app.

Desktop:

- Taken: every key in `APP_DESKTOP_KEYS` (`altspacevr-kit/features`), which holds the SDK's list plus M (mute), F, and
  from *files* I, J, K and L (swaying the hips), Escape (the menu) and F5 (reload). The mouse buttons click, use and look.
- F is free fall only for players who turned on Free Fall Shortcut in the app's Controls settings (Desktop & Mobile, seen
  in the app). It is off by default, so a creator may never see the clash; treat F as taken.
- Unclear, from *files*: B (it may record), V, N, P, 5 to 8, the arrows, the numpad, the square brackets, Ctrl, left Alt,
  Return, Backspace, Home, End, Page Up and Page Down. The kit's schemes use Return and Backspace; test any of these in
  the app first.
- No sign of use, from *files*: O, U, Y, 0, 2, 4 and 9.

VR controllers, where no face button is free:

| Button | The app's use | Can a page block it? |
| --- | --- | --- |
| Left X | mutes the microphone | No |
| Left Y, menu button | opens the menu | No |
| Right A | jumps | Yes |
| Right B | aims a teleport | Yes |
| Left stick, its click | walks, runs | Yes |
| Right stick, its click | turns and crouches, recentres a seated player | Yes |
| Triggers | click, use what the hand holds, grapple where allowed | Yes, but see below |
| Grips | grab | No |

The blocks are on [scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md),
Input Blocking. Blocking a trigger also stops it for held objects.

Players can change some keys in the app's Controls settings, so no key is certain to be free for everyone. After an SDK
update, or when a player reports a double action, compare this with the SDK's pages and that settings page again.

## Picking one

1. Start with what needs no button of its own: something in the world to click or grab, or the trigger of the object the
   player holds ([Held Events](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md#heldevents)).
2. For an action on every device, read `GRAB_ACTION` and `TRIGGER_ACTION`
   ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md), Which device
   sends what). They are the player's own grab and trigger, so act only while it makes sense, such as near the thing.
3. On desktop, take a key with no sign of use. `watchControls` and `wireMounts` refuse a scheme on a taken one; a key read
   straight from `key-press` or in a graph isn't checked, so check it against the list yourself.
4. In VR, take right A or B and block the app's use while the world needs it. Lift the block as soon as the action is
   over, since the player can't jump or teleport meanwhile. Keep X and Y out of it: the mute and the menu come along.
5. Name the button on the board or hint beside the thing, and press it once in the app, on desktop and in a headset,
   watching for a second effect. Play mode doesn't show every use the app has.
