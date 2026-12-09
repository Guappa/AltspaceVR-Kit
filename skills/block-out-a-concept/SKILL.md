---
name: block-out-a-concept
description: "Use before building a new world or area in Unity: agree its layout and look with the creator through a code-built three.js blockout rendered headless to eye-level views, plans and an overview."
metadata:
  sdk-checked: "4.0.38"
  sdk-checked-on: "2026-12-09"
---

# Block out a concept

A blockout settles the layout, the sizes and the look while changing them costs a line of code, before any Unity scene
exists. It is a concept, not the world: the Unity build comes from generators
([generate-geometry](../generate-geometry/SKILL.md)) that start from the blockout's measures.

## Build the scene

- Keep the blockout in the world's repo (`concept/blockout/`), with its own `package.json` pinning three.js and
  Playwright to exact versions, and its output folder git-ignored. Commit the renders shown to the creator beside it.
- Build everything from code in metres with y up. three.js is right-handed and Unity left-handed, so z changes sign
  when a position carries over; flip it in one place, not per value. Keep the layout's
  measures (rooms, walls, stairs, terrain heights) in one data module the scene reads, and carry the same values into
  the Unity generators rather than retyping them.
- Name each part's group (`roof`, `terrain`, `upper-floor`) so a view can hide a roof or a floor to look inside.
- Expose the ground's height as a function of x and z, so an eye-level camera stands on the terrain wherever it is.
- Draw flat-shaded low-poly materials from the world's palette, with a hemisphere light and a shadow-casting sun as a
  stand-in for the bake. It shows shape and mood, not baked brightness: judge light in Unity after the bake.
- For a template world, add editor-style objects drawn unlit beside the scenery, to show whether the world's light
  matches them ([start-a-world](../start-a-world/SKILL.md), A world players clone and decorate).

## Render the views

- List the views as data: a name, a camera (`position`, `target`, `fov`), or an orthographic half-height for a plan,
  plus an optional eye height above the ground, groups to hide and an interior lighting switch. Cover an overview,
  a plan of each floor, and eye-level views from where players arrive and stand.
- Render headless with Playwright's Chromium: serve the folder over a local HTTP server (ES modules don't load from
  `file://`), open the page once per view with the view in the query string, wait for a flag the page sets after its
  first render, then screenshot. Launch Chromium with software WebGL (`--use-gl=angle --use-angle=swiftshader
  --enable-unsafe-swiftshader`) so it renders on a machine or CI runner with no GPU.
- Log the page's console and page errors to the terminal: a broken scene otherwise renders as an empty sky.
- Have the page report triangles and meshes per view as an early sense of the budget; the real count comes from Unity
  ([measure-performance](../measure-performance/SKILL.md)).
- Screenshots shown to the creator render at device scale 2; look at every one before sending it.

## Agree it

- Send the views with what each shows and the questions still open, change the code, render again. Keep the agreed
  measures and the reasons for them in the world's design notes.
- Once agreed, the blockout's measures are the starting layout for the Unity build; a later change to the layout goes
  into the shared measures first, so the blockout and the world don't drift apart.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
