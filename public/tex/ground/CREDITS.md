# Ground textures (R17, B-map)

Photo-scanned PBR materials from [ambientCG](https://ambientcg.com) by Lennart Demes, dedicated to the public domain
under CC0 1.0 (https://docs.ambientcg.com/license/). No attribution is required; credited anyway.

| Game surface | File | ambientCG material | Source page |
|---|---|---|---|
| Roads, lot pads, kerbs | `asphalt.webp` | Asphalt010 | https://ambientcg.com/a/Asphalt010 |
| Grass | `grass.webp` | Grass004 | https://ambientcg.com/a/Grass004 |
| Dirt | `dirt.webp` | Ground015 | https://ambientcg.com/a/Ground015 |
| Sidewalks | `pavement.webp` | PavingStones006 | https://ambientcg.com/a/PavingStones006 |

The 1K-JPG colour and NormalGL maps were taken from the CC0 copy at https://github.com/zuujis-cc0 (repositories
ambientcg-materials-asphalt, -grass, -ground, -paving-stones; SHA-256 checked against their MANIFEST.tsv).
Changes: `tools/ground-tex/pack.py` scales each to 512 px and packs the colour map's brightness (R) and the normal
map (G, B) into one WebP image; the game keeps its own ground colours and uses these for the detail and the bump.

CC0 1.0 legal code: https://creativecommons.org/publicdomain/zero/1.0/legalcode
