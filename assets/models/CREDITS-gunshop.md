# Weapons store props (3INCH PUNISHER): credits and licences

The army-surplus props in the weapons store (`src/game/gunshop.js`, baked into `src/game/models/gunshop-props.js` by
`tools/gunshop-props/bake.mjs`) are third-party models released under **CC0 1.0** (public domain dedication). CC0
needs no credit; we credit anyway.

| Prop in the store | Model | Author and pack | Licence |
|---|---|---|---|
| Long gun case (`crate`) | `crate-medium` | Kenney, Blaster Kit 2.1 (https://kenney.nl/assets/blaster-kit) | CC0 1.0 |
| Range target (`target`) | `target-large` | Kenney, Blaster Kit 2.1 (https://kenney.nl/assets/blaster-kit) | CC0 1.0 |
| Drums on a pallet (`drums`) | `barrels` | Kenney, Space Kit (https://kenney.nl/assets/space-kit) | CC0 1.0 |
| Single drum (`drum`) | `barrel` | Kenney, Space Kit (https://kenney.nl/assets/space-kit) | CC0 1.0 |
| Generator (`generator`) | `machine_generator` | Kenney, Space Kit (https://kenney.nl/assets/space-kit) | CC0 1.0 |

Files came from the npm package `@netforge/asset-library-files` 0.2.0 (`library/lowpoly/crate.glb`, `target.glb`,
`barrels.glb`, `barrel.glb`, `generator.glb`), which ships optimized copies of these packs; its NOTICE lists each pack
with its CC0 licence. The bake keeps the shapes, lightly simplifies the gun case (meshoptimizer, 476 tris), and
repaints each model's palette into army olive drab or tan, keeping the red target rings.

The woodland camo, olive wall and camo net textures in the store are drawn in code (`camoTex`, `armyWallTex`,
`netTex` in `gunshop.js`); no third-party texture files.

CC0 1.0 legal code: https://creativecommons.org/publicdomain/zero/1.0/legalcode
