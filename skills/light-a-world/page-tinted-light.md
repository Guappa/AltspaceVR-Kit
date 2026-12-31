# Light the page recolours

A world whose page tints or dims baked light per player (a colour each corner of a room takes from a control) draws the
choice in a surface shader over the baked maps; the page itself writes only lights, colours and graph messages
([write-the-page-script](../write-the-page-script/SKILL.md)).

- Every glow, fill light and shader global the page recolours is saved in the scene in the colour the page starts it
  in, so the editor shows what a player first sees and a bake lights the room as the game starts it. A scene left in
  another colour misleads every lighting judgement made in the editor, and a baked light bakes that colour for good. A
  test reads the saved scene against the page's start colours.
- A tint zone reaches past the walls, floor and ceiling that bound it, and feathers only toward open space (another
  zone, the middle of the room). A feather that ends inside the room leaves the walls at half strength, which shows as
  a stripe of the baked colour along every inside corner.
- A hue or dim scales the zone's whole light by one factor, the same for every texel. A tint whose amount comes from
  each texel's own colour (a coloured share estimated texel by texel) multiplies the lightmap's block compression
  error into coloured blocks and halos. Judge a tint with the lightmaps compressed as the build ships them: an editor
  view of uncompressed maps shows neither.
