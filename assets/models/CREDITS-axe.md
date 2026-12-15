# Battle axe credits (R22, lane B-axe)

Everything the axe uses is public domain (CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/). No attribution
is required; credited anyway.

| Used for | File | Source | Author | License |
| --- | --- | --- | --- | --- |
| Axe model | `assets/models/axe/axe.glb` (Weapon_DoubleAxe) | Ultimate RPG / Fantasy weapons, poly.pizza | Quaternius (quaternius.com) | CC0 1.0 |
| Swing animation | `Sword_Slash`, `Idle_Sword` clips of the "Adventurer" character (not committed, 621 KB; baked keys in `src/game/models/axe-anim.js`) | Ultimate Modular Characters, poly.pizza | Quaternius | CC0 1.0 |
| Hit sound | `assets/models/axe/impact.ogg` | Impact Sounds | Kenney (kenney.nl) | CC0 1.0 |
| Swing whoosh | `assets/models/axe/dash.ogg` | RPG Audio | Kenney | CC0 1.0 |

Delivered through the npm package `@netforge/asset-library-files` 0.2.0 (package MIT, the art inside CC0 as above).
Changes: axe rescaled to 1.2 and its handle slimmed, edge split into its own mesh for the glow, packed to int16
buffers (`tools/axe/bake.mjs`); the slash clip retargeted onto our rig's arm, hips and lean (`tools/axe/anim.mjs`);
sounds turned mono 64k mp3 and played lower and slower (`tools/axe/sfx.mjs`).
