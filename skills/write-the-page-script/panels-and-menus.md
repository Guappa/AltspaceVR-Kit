# Panels, menus and labels

## Which kind of screen

- Menus and boards are the SDK's [UI Kit](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/ui-kit.md) on UI Panels. Draw them in HTML only
  for a layout the UI Kit can't make: the app copies the page's whole picture every frame, so enlarging it for screens costs
  every player ([performance](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md), Browsers). Measure both on a headset where the frame is tight.
- Screens drawn in HTML can share one page on that texture (the kit's `pageScreens`), each a `div` at its own rectangle
  shown on its own quad. Read [page-screens.md](page-screens.md) before building one: sizes, text, clicks, aiming, frames
  and the Play-mode check.

## Panels and cards

- A UI Kit card's button reports through `OnChange` with `e.value === "card:action"`, not a click (pressing one in Play
  mode: [test-in-play-mode](../test-in-play-mode/SKILL.md)).
- A page panel has a fixed pixel height and a UI Kit card's text wraps, so a card with one more row of words hangs below
  the panel while every width check passes. Size the panel for the most rows a card may take and have a test fail any
  card whose words wrap past that (the kit's `offerOverflow` with the theme's `offerWordRows`).
- `opacity` on a UI Kit button fades its label with it, and white letters on a faded colour don't read on a light panel.
  To mark one choice of several as picked, give it full colour and a ring (`borderWidth`, `borderColor`) and the others a
  pale tint of their colour with dark letters.
- Local-only effects (hiding rooms, UI panels) happen on the local client and never touch space state. Hide rooms with
  `SetActive`, but never a page-built UI panel: switching its object back on rebuilds its tree empty. Set its root
  element's `style.display` to `"none"` instead, which also takes it out of the pointer's reach.
- A panel reads from behind its forward axis: turn its object to look away from the reader.
- A panel's words use its own pixels: for bigger words on the same face, reduce its pixels and scale its object up equally.
- Size text and buttons for the farthest reader (a menu's zone edge): scale the arm's-length legibility floor by the
  ratio of reading distances ([Meta's typography](https://developers.meta.com/horizon/design/styles_typography/)).
  Hit targets follow that rule too ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)).
- A press goes to the nearest UI or Menu collider under the pointer (no other layer takes clicks), so a panel laid over a clickable prop must sit in front of the prop's own clickable collider: a box collider round a notice board reaches past its face and takes every press.
  Stop such a collider at the face, behind the panel, and check with a ray from where a player stands.
- Panel styles: a column of text that
  overflows its panel squeezes its lines into each other: give text `flexShrink: 0` and fit the words to the space.

## Words, labels and pictures

- Page panels wait for the page to load. Fixed words (rules, a sign) are painted on the model and show on arrival;
  live words use a panel over that face or scene-built text below. Paint with Pillow, taking game values from the page's
  own constants so the two agree.
- A label or nameplate that fits its text is scene-built BSText with the SDK's Y-axis Billboard and a 9-slice SpriteRenderer plaque
  using a BS/Mobile unlit cutout material ([rendering](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md),
  [special components](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/special.md)). The page supplies
  text; on text changes alone, a graph resizes the plaque from TMP's preferred width plus padding. The graph fades the
  label by distance and hides it by state, for example while its object is ridden or in use.
- A panel picture (a card's `image`, a `backgroundImage`) never comes from the world's `Resources` folder: `res:` loads
  through the app's own Resources, which a world's bundle doesn't add to, so it works in Play mode and shows blank in
  the app (`Player.log`: "No texture or sprite in any Resources folder"). Keep pictures as flat lower-case files in
  `Assets/WebRoot`, which the Builder uploads ([publish-a-world](../publish-a-world/SKILL.md)), and give the panel the
  full address, `new URL(file, location.href).href`: it loads only http and https. A `data:` URI also works but crosses
  the bridge as base64 on every set. Give a picture a transparent margin, as a downloaded texture isn't clamped. On a
  second visit to the world in the same app session the app never even requests a picture address it saw on the first,
  so every panel shows blank until a restart: add a per-visit query (`?visit=<load time>`) to each address.

## A menu that faces every player

- A menu for something that fills its spot (a tower on a pad, a trap on a road) orbits the spot's centre and faces every
  player, so it reads and takes presses from any side (the kit's `spotMenu`): a page-made pivot at the centre carries
  the SDK's Billboard, Y axis only with a little smoothing (a panel read up close then doesn't jitter with each step the
  reader takes; a health bar's billboard is set differently, as [build-game-props-and-effects](../build-game-props-and-effects/SKILL.md) says), and the panel hangs off it toward the
  viewer at the scene spot's distance and height. The billboard follows the camera's position, never its rotation, so
  pointing at the menu doesn't move it, and the app runs it per viewer with nothing from the page. Every such menu
  orbits unless the user names an exception (`orbit: false` stands it at the scene's pose). Never place by the head: the
  scene's `pose-update` comes only while the player moves (the desktop client sends it only on a teleport). The zone
  that opens it is round about the spot, the same reach from every side like a pole, not a box, which leaves corners and
  flat sides that open the menu from some directions and not others: a convex cylinder mesh collider as the trigger, one
  unit mesh stretched per spot. Size it a reading distance past the ring the menu swings on (about 2 m for a menu nearly
  3 m wide). A spot that sits in a path people walk (a trap on a road) gets its zone round a marker beside the path (its
  sign), and its menu hangs just past the marker from the player (the kit's `beyond`), so walking up to the marker never
  puts the panel in their face. Keep about a metre between neighbouring zones, including those across a slope or a road;
  let a zone trim its radius to keep that gap rather than trusting the layout. Track every zone the player is in, newest
  last, falling back to the newest still occupied on leaving one. A panel meant to be pressed from
  close by, or from further than the app's default, sets its own Pointer Range
  ([UI panels](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/ui-system.md)).

## Following panels and page-board controls

- For a panel summoned level in front of the player that then follows, pins or dismisses, use `wireFollowingPanel`
  (features). Read [following-panel.md](following-panel.md) for its native graph and permission/input wiring.
- For accessible page-board controls use `pageSlider` and `pageTransport` (ui): labelled native range inputs and
  buttons, keyboard controls, disabled states, and matching `press(action, across)` / `press(action)` routes from
  `wireScreenClicks`. Slider limits, steps and value text, transport labels and handlers are world inputs.
  Include the normal page-board style, test the largest labels, and dispose the controls when their screen is removed.
