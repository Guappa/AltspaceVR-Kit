# Screens drawn on the world's page

For a layout the SDK's [UI Kit](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/ui-kit.md) can't make; menus and boards start there.

- Every such screen can share one HTML page on that texture (the kit's `pageScreens`): the page is
  a fixed-size sheet (2048 x 1536 in that reference, set from Visual Scripting), each screen is a `div` at its own rectangle of the
  sheet, and each screen in the scene is a quad whose UVs show that rectangle, often inset in a modelled frame (sign,
  bulbs, bezel in geometry; only the flat panel is the page). One layout table, read by the scene build and the page,
  names each screen's rectangle and its quad, so the two never drift. HTML and CSS draw it, so tabs, cards and text
  fitting cost nothing new; the cost is one texture's pixels shared by every screen, and a repaint of any screen
  repaints the sheet. Each player's page paints its own sheet, so a screen can differ per viewer for free (their tab,
  their achievements, their rank) beside what room state shares (who plays where), and a tab switch never leaves the
  page: no round trip, no panel rebuilt.
  - The page sends a named scene message once its sheet exists. An OnJsReturnValue graph sets the browser size
    from the shared layout; a Start graph loses to the SDK's size reset while loading the space.
  - Pin the viewport to the sheet width/height and `1 / devicePixelRatio`. Turn back retained web-view zoom with a
    transform on `body`, using `visualViewport.width`, `height`, `pageLeft` and `pageTop`, never its `scale` or a
    transform on `html`. Recheck on resize, visual viewport resize/scroll and once per second. Every press maps
    sheet pixels through the current body transform to client coordinates before `elementFromPoint`.
  - Draw each screen at its design dimensions and scale it with CSS into its sheet region. One layout scale adjusts
    texture allocation; the scene uses those same effective dimensions and UV regions. Keep bounds/overlap tests.
  - Aiming at a screen (a crosshair, a drawing cursor) follows the laser's `pointer-move` on the quad, which shakes with
    the hand; the kit's `wireScreenAim` maps it to sheet pixels and smooths it, hard while it creeps and lightly while it
    sweeps, so a resting aim holds still without lagging a fast one. A press still comes from `click`, as players on
    older apps get no pointer events
    ([GameObject API](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/gameobject-api.md), Events).
  - Share a refresh pacer: a 250 ms beat, a refresh requested after 100 ms, at most three changed screens per frame,
    all changed screens immediately on a press. State keys skip unchanged screens; changed fields update in place.
    Canvas `measureText` widths in the actual font are cached; shrink to the minimum then ellipsise, without layout
    reads. Titles, prices and button labels use that fitter. Every text-bearing part has an opaque background.
  - No text under 18 design px (the kit's `PAGE_TEXT_FLOOR`; its fitter never goes lower): at a 0.8 region scale that
    is about 14 texels, the least a headset reads from a board at arm's length. A 0.8 m board designed at 960 x 480
    and drawn at 768 x 384 is about one texel per display pixel at 1.2 m on Quest 3. A browser sweep over every
    content state checks that each text element, card and panel holds its content (a card clips what overflows it).
  - A screen's frame stays off any material that moves vertices (a seasonal snow shader lifting upward faces): the
    screen sits millimetres in front of its backing, and a lift that varies by position pushes part of the backing
    through the screen as a hard-edged triangle that the head-on screen check does not see.
  - A board's reader needs reachable ground and a clear view: find a spot 1.0-1.4 m in front of the face along its
    facing, on walkable ground connected to a road or walkway and outside solid collider footprints, including
    fully upgraded traps, pads and placed buildings. From 1.6 m eyes, rays to the centre and all four corners must cross
    no collider or visible mesh, including collider-free dressing and the frame itself. Trap boards stand inside
    their road's fenced corridor or at a gap; frames stay off roads, walkways and firing lines. Use the same check
    for placement and verification on every map; a failure names the board, map, blocker and a fix to try.
  - After any hook-up that builds screens, run the world's Play-mode screen check: it draws each screen head-on and
    compares it with the sheet region its UVs name, catching a stale mesh or a wrong region that every number misses.
  - A shader looked up by name (a [BS Material](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/rendering.md#material)'s
    shader name, or `Shader.Find` at run time) resolves only the SDK's built-in shaders, so a world's own shader named
    there falls back in the app. Use the SDK's shipped unlit shader reading `_MainTex` by name, or a world's own unlit
    shader on a normal material referencing the shader asset, so it ships in the bundle. The crop lives in the mesh's UVs, as [PageScreens.cs](../../unity/Editor/PageScreens.cs) builds it from the layout. Run `BSMaterialShaderCheck.Report()`. A frame never shares the screen material: the app replaces its texture with the page, turning a shared frame page-coloured.
  - `index.html` needs `<html world-asset hide-space-info>`: keep `world-asset`, bare or an absolute HTTPS URL, so the built scene loads; without it players can fall. `hide-space-info` hides the SDK's "Loading..." details. The kit's checks and build guard enforce it; see [page attributes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md#page-attributes) and [publish-a-world](../publish-a-world/SKILL.md).
  - SDK Play mode keeps the space browser's page between Play runs; a rebuilt `script.js` loads only on the run after
    (its log shows a new page id), so check a screen change after a Play restart.
  - Clicks: each screen's quad has a collider and the page keeps its world corners (bottom-left, bottom-right,
    top-left). A click's world point projects onto the two edges for how far across and up, scales into the screen's
    rectangle as a page pixel, then through the sheet turn-back to client coordinates; `document.elementFromPoint`
    finds the element there; its nearest ancestor with a `data-act` attribute names the action. Any element is a
    button by carrying `data-act`, with no collider of its own.
  - A world-wide leaderboard there lives on the creator's own server: the host posts each finished game, every page
    fetches the board about once a minute and adds the room's unconfirmed games itself, so scores outlast the room and
    rank everyone who ever played. The board's name follows the address the page loaded from, so the test world never
    writes to the live one's board. Per-viewer extras (achievements, a chosen skin) stay in local storage.
  - Live scores there need no server and almost no room state: the player's page sends its inputs and every other page
    replays the same game from the same seed, with room state holding only who plays where. The kit's deterministic
    sessions and stations do this ([build-a-board-game](../build-a-board-game/SKILL.md), Arcade machines).
