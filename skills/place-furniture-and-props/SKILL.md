---
name: place-furniture-and-props
description: "Use when furnishing a room or placing props and scenery players can touch: placement, seats, solidity, real-world plausibility and standard dimensions (a chair or table the wrong size), and a modular grid with pivot conventions."
metadata:
  category: "world"
  sdk-checked: "4.0.45"
  sdk-checked-on: "2026-12-11"
---

# Place furniture and props

## Furniture and props

- Orientation: measure, don't eyeball. Raycast down the piece's centre line: the backrest is the high side, the seat the low
  side (chesterfield arms are as tall as the back, so averaging fails).
- Furniture you sit on needs colliders; seats are the SDK's Seat prefab at cushion height, named "Seat <Thing> <Where>" with
  the blue `sv_label_1` Scene-view icon, feet on the surface below and an exit position on the floor that a player-sized
  capsule fits at (behind the seat at tables, in front otherwise).
- A bed or pod you lie in is a seat tipped onto its back: its up runs along the bed toward the pillow and its forward
  points at the ceiling, so the seat pose's legs (down its y, toes along its z) stretch out flat. Give it its own pose with
  straight legs (feet about 0.86 m below the pelvis) and view mode Follow Seat so the player looks up; the app lays the
  avatar flat. The SDK's floor placement and seated headroom don't apply to it; check its exit only.
- Leave walkways wide enough for a player capsule between furniture; players get stuck between a sofa and a table.
- Generators assert real-world sizes rather than eyeballing them. We recommend these, from the US accessibility standard
  ([ADA standards](https://www.access-board.gov/ada/)), because a room built to them reads right at a player's real
  height: headroom and doorway height at least 2.03 m, a doorway's clear width at least 0.82 m, step risers 0.10 to 0.18
  m with treads at least 0.28 m, handrails 0.87 to 0.97 m, tables and work surfaces 0.71 to 0.87 m, bench seats 0.43 to
  0.49 m, and a service counter no higher than 0.92 m. Ceilings are a choice above that: rooms read domestic at about
  2.4 to 2.7 m, and tall players feel a low ceiling first
  ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)). A stylised world scales them all
  together, never one at a time.
- Modular pieces share one grid: we recommend 1 m (0.5 m for fine interiors) for walls, openings and repeated props'
  footprints, with floor props pivoting at their bottom centre and wall props at their back centre, because a placement
  is then a spot on the floor or the wall and Unity's grid snapping keeps hand edits in line with generated ones
  ([grid snapping](https://docs.unity.com/en-us/engine/current/manual/working-with-scenes/scenes-manage-gameobjects/grid-snapping));
  alternative: free placement, for natural scenery that has no grid.
- A table people put grabbables on gets a collider matching its top (Hand-solid scenery, below); model colliders are
  often a tiny default box at floor level. Pure decoration (presents) gets no collider at all.
- Things placed on furniture (doilies, books) must sit wholly on or in it: check bounds against the surface, nudge or scale
  until nothing hangs off or clips through. Props side by side (two candles, a row of jars) get checked against each other
  the same way.
- A stack or pile (firewood) is settled by a drop test against what's under it, each piece on its largest flat face, with
  small air gaps; pieces placed by eye float or sink into each other.
- Every generator that places static scenery ends by running the placement check (`AltspaceVRKit.ScenePlacement.PlacementCheck` in the kit's Unity package)
  on what it placed, against the visible meshes, never the colliders (a walkable ground collider is coarser than the
  ground you see): a resting piece's lowest points within 1 cm of the surface under them, a hung piece's attachment points
  on its declared support, and anything moving or floating on purpose named in an explicit opt-out.
- Seat a post, bar or trunk by sinking its foot 3-5 cm below the ground sampled under that foot, never at a typed height:
  on a slope a typed height leaves one side hovering. The floating check counts a foot that passes through a surface as
  standing, so a sunk foot passes wherever the ground lies.
- Loose props (tools on a rack, urns, a ledger, a wheelbarrow) are their own models (reusable across worlds), and
  live in the scene: a generator seeds them once from a layout file as prefab instances in a container beside, not under,
  anything a hook-up rebuilds, skips every seed already in the scene, and never moves one. After that they are moved by
  hand. The seeding menu ends with the placement check; a loose prop leans, tilts and stands on uneven stone, so it rests
  when its lowest point meets what is under it (other props count, an urn stands on its stand), not when its whole base
  does. A leaning prop also needs its upper half on something (a board, a wall, another prop), measured from just
  behind each corner: a line cast from a point lying on a face never meets that face, so exact contact reads as air. A
  hung prop holds on at the top of the side facing the wall its seed names, not at its pivot. The check also
  fails any non-static object inside a prop (a rack peg, a displayed weapon, the shopkeeper), skipping volumes such as
  mist that wrap the whole prop: a layout drawn before the rack was filled puts props on its pegs.
- An animal or prop resting on something soft or curved is placed for its whole footprint at its real heading: cast
  down under each foot (paws at about +-0.1 m across and +-0.18 m along a cat) and keep the spot only where every foot
  lands within 2 cm of the same surface and clear of seats; a single centre ray puts it half over a mattress edge or
  sunk into the gap behind a cushion. A test casts the same feet on the built scene.
- Contact shadows under resting pieces: [light-a-world](../light-a-world/SKILL.md), Who receives what.
- Join pieces into one surface only when the real object is continuous: built-in elements weld, installed furniture
  keeps its construction (both defined in the kit's rules for every world). Check all static mesh pairs with room-space
  BVHs; allow designed penetrations by part name and physical reason. Shared split vertices are seams, not crossings.
  Check flat standing bases and mount contact separately from overlap.
- Pictures need their backing clear of the wall surface, or the logs show through the canvas.
- Plates on log walls (sockets, switches): measure the wall across the plate's whole footprint against visible geometry
  only (temporary mesh copies on a spare layer; wall colliders are flat boxes that don't follow the logs, and merged copies
  of the plate's own parts get in the way), seat the plate's back box 2 mm proud of the highest point and run it back into
  the log, and pick a height on a log's crest. Unmerge, or keep unmerged, anything you move after merging
  ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md)).
- Floor lamps and pendants seen from below need closed undersides.
- Curtains: plain panels on rings, folds of uneven width that deepen towards a softly uneven hem, ending a little below
  the window unless asked otherwise; tie-backs and swags read as costume. Cloth that shows the wall's grain through it
  reads as tinted film, so keep it nearly opaque; a woven tile with a normal map (threads, slubs, a stitched hem) is
  what makes it read as fabric where the window's spill light reaches it (when a normal map shows:
  [light-a-world](../light-a-world/SKILL.md)). Lightmap it with the room: probe-lit cloth by a window takes the window
  spill lights' glare and floats. Seat each bracket on the visible wall (raycast temporary copies of the log meshes, rod
  on a log crest) and keep every ring between the brackets.

## Hand-solid scenery

- Every collider is a simple primitive (box, capsule, sphere), never a mesh, except one coarse walkable-ground mesh per
  outdoor map ([optimize-meshes-and-materials](../optimize-meshes-and-materials/SKILL.md)).
- Collider sizes come from each model's measured bounds (or the builder's own exported numbers), never from numbers
  copied by hand into a second script: a builder that changes a model would leave a copied size silently wrong.
- A collider fits its surface: on it or up to about 5 cm inside it, never outside, since being stopped by air beside a
  tree is worse than brushing partly into it. Unity has no cylinder collider, so upright round things (trunks, turrets,
  posts, pillars, a specimen tube) get a capsule of their width and height with the rounded ends buried in the ground
  and the canopy or roof; rocks get one or a few boxes inside their outline; a fence gets a thin box per straight run at
  its rails' height and thickness; a curved bench a handful of straight blocks, each no more than about 5 cm off the
  curve. A shelf and everything on it is one box, a console one box.
- A table collides only as a slab about 5 cm thick matching its top (the generator's `TABLE_SLAB`), on the blocking
  layer below, and nothing under it needs a collider. For a round top we recommend two thin boxes crossed at 45
  degrees, an octagon within a few centimetres of its edge; more boxes fit closer, and a capsule that wide swells into
  a ball.
- Soft or small things get no collider at all: bushes, flowers, grass, small plants, loose dressing and small props
  (glasses, bottles, books, cups) a hand or body would expect to brush through. A group of small things inside or on
  something larger (a shelf of glasses, a crowded counter) collides as that larger thing alone, with one simple
  collider for the whole shelf or counter. Small props players pick up are grabbables and follow the grab rules instead.

- Hands pass through anything players can stand on or teleport onto, except UserLayer8 and Grabbable (the SDK's [layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md) page), so
  solid things are placed by role: walls, pillars, signs, tables, fences, trees and rocks within reach, building and
  tower bodies, furniture, props, barricades and gates go on a UserLayer9-15 layer (popular social worlds do the same,
  so nobody climbs what the creator didn't mean them to), where hands and bodies bump into them and the teleport line stops with a red cross (nobody
  teleports into a wall or onto a table). Floors, ground, roads, terraces and stairs stay on a walkable layer so
  teleport lands there; hands pass through those unless they move to UserLayer8, which only after it's shown that the
  hand's grab scan never takes hold of a plain floor on it.
- Scene report check for colliders off their role's layer: [test-in-play-mode](../test-in-play-mode/SKILL.md).
- A surface nobody should end up on (palisade and watchtower tops, rock tops, ground beyond the bounds, and roofs unless
  the world lets players onto them) goes on the same blocking layer
  ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)): the teleport line
  stops at it with a red cross before anyone lands, nobody can stand on it, and hands bump into it. The out-of-bounds
  guards ([keep-players-in-bounds](../keep-players-in-bounds/SKILL.md)) stay as the backstop (flying, odd angles) but
  rarely fire. A roof the world lets players stand on stays on the walkable layer, and the guards leave it alone.
- Hands pass through wherever they do fine work: a game board, a workbench or any spot where players pick up and place
  small things (chess on a side table is clumsy enough without the hand bumping the board). There the play surface
  stays hand-passable while the rest of the furniture (legs, sides, the table's own edges away from the board) is
  solid.
- A hand-solid collider is a simple box with no gap a hand can wedge in: furniture against a wall shares one box, and
  narrow gaps between solid props are closed or widened.
- A row of irregular parts (palisade stakes, each with its own wobble and lean) gets a box per stretch, fitted to the
  parts as built and faced at the most recessed one, splitting the stretch wherever one more part would sit over 5 cm in
  front of the box. A worst-case box for the whole row leaves hands 10-20 cm inside the logs.
- A part built from a skeleton and rounded (a skinned trunk) is measured on the built surface, not the skeleton, which
  the rounding and the bulge move.
- A face half covered by a neighbouring shape (overlapping mesas) still gets its boxes along its whole length: lining
  only faces wholly in the open leaves gaps the walk, and a player, slip through into the rock.
- A layer can change what a light reaches (its culling mask), so moving objects between layers is checked against
  every light's mask before and after, and a rebake follows if lighting changed.

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [building-in-unity/layers.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)
- [building-in-unity/seats.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/seats.md)
