# Grenades, Tactical Belt and knife credits (R20, lane B-nades)

Every model, texture, sound and animation here comes from a downloaded free asset, adapted for the game.

| Used for | File(s) | Source | Author | License |
| --- | --- | --- | --- | --- |
| Grenade | `assets/models/grenade/k-weapon-grenade.glb` → `src/game/models/grenade.js` | Weapon Pack, via https://github.com/Touhid-HZ/shooter-asset-library | Kenney (kenney.nl) | CC0 1.0 |
| Knife | `assets/models/grenade/k-weapon-knife-sharp.glb` → `src/game/models/knife.js` | Weapon Pack, same collection | Kenney | CC0 1.0 |
| Belt webbing, grenade pouches, knife sheath (texture and pouch shape) | `public/gear/tac-vest.webp`, `src/game/models/tac-belt.js` | "Tactical Vest" proxy, MakeHuman community assets, via https://github.com/RavinMaddHatter/Madhatters-Table-Top-RPG-Mini-Maker | Mindfront (Sweden) | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) |
| Throw, knife stab and two slashes (hand paths) | `src/game/models/nade-motion.js` | KayKit Character Pack: Adventurers (Rogue clips), https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 | Kay Lousberg (kaylousberg.com) | CC0 1.0 |
| Pin, spoon, throw, bounce, belt, knife draw/sheathe/slash sounds | `public/gear/sfx/*.mp3` (originals and license texts in `assets/models/grenade/sfx/`) | RPG Audio, via https://github.com/pigdevstudio/assets | Kenney | CC0 1.0 |
| Bounce and stab hit sounds | `public/gear/sfx/impact*.mp3` | Impact Sounds, via https://github.com/CodingQuests/2D-Roguelike-Tutorial-youtube | Kenney | CC0 1.0 |

Changes: the Kenney models reoriented, rescaled to real size (grenade 14 cm, knife 30 cm), duplicate vertices removed and
packed to int16 buffers (`tools/grenades/pack-grenade.mjs`, `pack-knife.mjs`). Tactical Vest (CC BY 4.0, Mindfront):
one pouch cut out and simplified, rescaled to fit a grenade, a knife sheath made from the same pouch, its texture
downscaled to 1024 px WebP, and a strip of its MOLLE webbing used as the belt (`tools/grenades/pack-belt.mjs`). KayKit
clips: the hand paths sampled relative to the body (`tools/grenades/sample-motion.mjs`) and played on our rigs, the stab
stretched forward. Sounds: converted from OGG to mono 96 kbps MP3, pitch varied a little at play time.
