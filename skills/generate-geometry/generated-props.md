# Generated skeleton, props as assets

A generated world splits in two: a skeleton a generator builds, and props that are their own assets.

- **The skeleton is generated, then handed over**: the base structure and everything built into it. Once the creator
  accepts an area, the generator stops owning it (see Who owns an object) and later changes to it are edits in the
  scene; a new area comes from a run that adds only that part.
- **Everything placed inside is its own asset**: furniture, consoles, terminals, racks, lockers, crates. The generator
  builds each design once around its own origin and exports a model per design: the visible mesh, its primitive collider
  boxes (as Generated geometry writes them) and any blink groups, plus a layout file with the design's seats in its own
  space and a suggested starting spot per copy. The rebuild makes a prefab per design and places each suggested spot
  once, keeping a ledger of what it has placed, so a copy moved, duplicated or deleted by hand stays that way; updating
  a design updates every copy where it stands, and the skeleton's generator never touches them. To move a copy, move it
  in the scene: the ledger keeps a placed copy from ever being placed again.
- Checks that span both run on the scene as it stands, props included: seat feet, exits and headroom, light probes and the
  teleport guards. The generator's z-fight scan places each prop at its suggested spot, so a cupboard built flush against a
  wall is still caught.
- A lamp that stands out from a wall or ceiling (a bulkhead lamp, a desk lamp) lists its light in the design's own space;
  how the lamp and its fixture are lit is in [light-a-world](../light-a-world/lights.md), Lights.
- A prop's own sounds travel with its design too: [make-sounds](../make-sounds/SKILL.md), Placing sounds.
- Set dressing that an in-world screen reports on (a containment list, a crew manifest) is laid out from the same table
  the screen is drawn from, so a tube the screen calls breached is the broken one and the two can't drift apart.
- A builder that runs along a wall (a counter, a locker bank) takes a start, a run direction and the way it faces; a run
  that turns the other way starts from its far end, so one local layout covers both.
- Liquid that should feel alive: bubbles as thin shells inside the liquid carrying a sparse tiling alpha texture (unlit,
  drawn just before the liquid so the liquid tints them), scrolled upward by BS/Mobile Unlit's Scroll Speed from SDK
  4.0.46 ([Mobile Shaders](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/shaders/overview.md), Scroll and
  Wind), or by a clip on the material's `_BaseMap_ST` on another shader; what
  floats in it as its own part with a slow looping drift (centimetres, a few degrees), each container's loop a different
  length so none move in step. Anything hung from the lid reaches into the lid, so the drift never shows a gap.
- Leafy foliage is made of cards cut out of a leaf sheet (alpha clip, both sides drawn). Dense random cards always end
  up with two lying nearly flat against each other somewhere, so a card that would is re-angled before it is placed, and
  repeated growth (vines up a trellis) climbs in steps of its own per vine, never in step with its neighbours. Whether a
  world's foliage is cards or opaque shapes follows its style and is measured first
  ([optimize-meshes-and-materials](../optimize-meshes-and-materials/cheaper-shaders.md), Cheaper shaders).
- A run that stands against a wall (counters, shelves) is declared on its room as a wall feature, from the same table the
  layout places it with, so the wall behind it gets no ribs, trim or kick plate for it to cut through. A hanging fixture
  over a table sits between the ceiling's light panels and hangs on rods that clear them. Anything spanning a ceiling
  (a light panel, a frame rib across it, a pipe) is left out wherever it would cross an opening in it (a ladder's hole),
  with a few centimetres to spare; anything rising into a ceiling (a reactor's collar) keeps the light panels clear too.
  Check a new opening by looking up through it from below, and down through it from above.
- A fixture that hangs from a beam reads its spot from the same list the beam is built from, and a clash is fixed by
  resizing the fixture before moving its support: a moved beam has to clear every arch and wall it now crosses, and the
  build fails on a hanger with no beam over it or a beam that anything else passes through.
- Equipment needs its own finish: painted with the hull's panel texture (its seams and blotches), a console reads as part of
  the wall. A lamp board reads as fitted equipment when it is a framed field of inset dark plates, each with a printed
  legend, mostly lamps standing proud of the plate and now and then a plate of toggles and knobs instead. Printed marks keep
  the clearance above, or lie flush with a depth offset. Nothing is mounted where a monitor
  stands over the board (its bezel's footprint plus a margin), and the rest of the board stays; lamps running under a
  screen read as clipping. The frame fits the blocks it holds, so no empty strip shows inside it.
- In a textured world, every surface bigger than a hand wears a tiling texture family (panel seams, rivets, grime,
  wear), never a flat palette colour: one plain surface beside the textured world reads as an untextured placeholder.
  Palette colours are for small parts (lamps, handles, knobs, legends). A new finish gets its own family and texture;
  family keys stay out of the palette, because the palette is laid out in sorted key order and one added key shifts
  every cell after it, out of step with the palette texture the deck already uses. Every model's palette UVs belong to
  the palette of the run that wrote it, so a run that changes the palette texture has every model in the project copied
  from that same run, not only the designs that changed: a model left from an older run lands its parts on other cells
  and shows them as wrong or glowing colours. A family's material `<prefix>_<family>` with no remap on its model (deck
  or prop) maps to the world material named `<family>.mat`, so a new finish needs only its texture pair and that
  material. Measure which flat keys cover the most prop area (sum face areas per key from the generated designs) before
  choosing what to texture.
- Architectural detail (skirtings, cornices, door casings, panel edges, pipe runs) we recommend drawing from a trim
  sheet: one texture of horizontal strips, each a profile, that long thin faces map onto by their UVs
  ([trim texturing](https://gdcvault.com/play/1022323/The-Ultimate-Trim-Texturing-Techniques)), because one sheet and
  one material then dress every run in the world at any length; alternative: a texture per part, simpler for a world
  with only a few kinds of trim.
- Blinking lamps: the lamps that blink go into a few blink-group meshes per design, each with a Legacy `Animation` looping a
  clip that switches its `MeshRenderer` (`m_Enabled`, constant keys). Each group gets its own rhythm and loop length (a
  status lamp that drops out now and then, a slow pulse, bursts of chatter), seeded per design, so boards never fall into
  step. Culling Always Animate, since a renderer the clip switched off counts as unseen and Based On Renderers freezes it
  dark; keep blink groups out of Contribute GI so their glow doesn't bake. About one lamp in nine blinking looks alive
  without turning the board into a light show.
- A warning strobe (a beacon on a wall) blinks in a group of its own after the ordinary ones, a sharp double flash about
  once a second, every strobe of the design in step; its lens flashes over a dark lens, so it never leaves a hole when off.
  Adding the group past the ordinary three leaves designs that spread lamps over those three by count untouched.
- Every way into a room carries the room's name on the side it is approached from, beside the opening (a projecting blade
  sign above the door plate), including openings between rooms and stair feet; an opening onto no walkable space (a lift
  shaft) gets none, and a lift landing gets its sign inside beside the gate. A deck whose signs would overflow the sign
  atlas gets a sheet of its own with its own material, and its signs live with that deck's hub so they draw anywhere on it.
- A "you are here" deck plan is a wall prop drawn from the generator's own room table, so it can't drift from the rooms:
  the deck's spaces, doorways and shafts, the reader's room lit up and a marker where they stand. It is turned so the way
  its reader faces is up (a plan on a south wall is turned half round), which keeps left and right true on the wall.
  Hang it on a long wall only, above the hand-height trim, with a small lamp of its own over it. Choose each spot by
  casting rays over the plaque's footprint from where its reader stands: every ray must reach the wall at one depth, so no
  rib, plate, sign or prop sits in front.
