---
name: make-a-landing-page
description: "Use when a world's page address should show a landing page in an ordinary browser (a website for the world, what people see when they open its link): a page hidden inside the app so the world's boards are untouched, link previews for Discord and search, a header player for the page's tracks with play, pause, next and mute, and a picture gallery with a lightbox."
metadata:
  category: "testing"
  sdk-checked: "4.0.47"
  sdk-checked-on: "2026-12-20"
---

# Make a landing page

A world's page is also a web page at its address, so the same `index.html` can greet someone who opens the link in a
browser. The landing page lives in that page, shown only outside the app; inside the app the page draws the world's
boards as before.

## Showing it only in a browser

- The landing content is plain HTML in `index.html` under one element with `hidden`, styled by its own CSS file, so
  nothing of it shows in the app or on a board drawn from the page.
- The page script shows it only where the app's bridge never arrives: it listens for the SDK's `bs-loaded` and, after a
  short wait (a couple of seconds), unhides the landing element if `BS` still doesn't exist
  ([quick start](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/quick-start.md)). A landing
  script never touches the world's own setup, so a slow bridge only delays the landing, never the world.
- A join link uses the world's `altspace://` address, with a second link to its altvr.app page for someone without the
  app.

## Link previews

- `<title>`, `meta name="description"` and the Open Graph tags (`og:type`, `og:url`, `og:title`, `og:description`,
  `og:image` with its width and height) plus `twitter:card` give Discord, chat apps and search a card with a picture. The
  app itself takes the world's name and pictures from altvr.app, not these tags
  ([page attributes](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md#page-attributes)).
- The preview image is a 1200 × 630 picture at an absolute address on the world's own host;
  [generate-images](../generate-images/SKILL.md) can make one.

## A header music player

- A sticky header holds the track title, previous, play or pause and next (the kit's `pageTransport`), mute, and a
  volume slider (the kit's `pageSlider`), both from `altspacevr-kit/ui`
  ([write-the-page-script](../write-the-page-script/SKILL.md)). The track list is a hidden list in the HTML, one
  `data-src` per track, played in order and round again.
- Nothing plays until the visitor presses play: browsers block sound before a click anyway, and a page that starts
  loud is closed. Volume starts at about 40 % (a page plays at full volume by default, far louder than a world's
  music) and the browser remembers the visitor's level in `localStorage`.
- Each track loads only when it plays (`preload = "none"`), and the tracks are compressed for the web, around 96 kbps,
  so the page opens fast ([make-sounds](../make-sounds/SKILL.md) for levels).

## A gallery

- Pictures are WebP, small on the page and linked to a larger copy. A click opens the larger one in a lightbox over the
  page, which closes on a click anywhere, Escape or its close button.
- The page can show what's new from the same patch notes the world's version board uses (`notesFor` and
  `shownVersion` in `altspacevr-kit/features`, [publish-a-world](../publish-a-world/SKILL.md)).

## Files

Every file the landing uses (CSS, pictures, tracks, the preview image) sits directly in `Assets/WebRoot`, never in a
folder: the Builder uploads only files at that level ([start-a-world](../start-a-world/SKILL.md)), so a file in a
folder works in Play mode and 404s once published.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [getting-started/quick-start.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/getting-started/quick-start.md)
- [building-in-unity/publishing.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/publishing.md)
