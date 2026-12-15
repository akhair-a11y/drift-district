# Deathmatch yard props (CINDER YARD): credits and licences

The cover props in the deathmatch yard (`src/game/dm-arena.js`, baked into `src/game/models/dm-props.js` by
`tools/dm-props/bake.mjs`) are third-party models released under **CC0 1.0** (public domain dedication). CC0 needs no
credit; we credit anyway.

| Prop in the game | Model | Author and pack | Licence |
|---|---|---|---|
| Wrecked car (`wreck`) | `sedan` | Kenney, Car Kit (https://kenney.nl/assets/car-kit) | CC0 1.0 |
| Generator (`generator`) | `machine_generatorLarge` | Kenney, Space Kit (https://kenney.nl/assets/space-kit) | CC0 1.0 |
| Barrels (`barrels`) | `barrels` | Kenney, Space Kit (https://kenney.nl/assets/space-kit) | CC0 1.0 |

Files came from the npm package `@netforge/asset-library-files` 0.2.0 (`library/lowpoly/sedan.glb`,
`generator_large.glb`, `barrels.glb`), which ships optimized copies of these packs; its NOTICE lists each pack with
its CC0 licence ("each archive's License.txt reads License: (Creative Commons Zero, CC0)"). The bake keeps the shapes
and the palette colours, scales each model to its spot in the yard and builds the hitboxes from its vertices.

CC0 1.0 legal code: https://creativecommons.org/publicdomain/zero/1.0/legalcode
