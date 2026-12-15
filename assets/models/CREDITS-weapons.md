# Weapon model credits (R15, lane B-weapons)

All gun models in `assets/models/guns/` (packed into `src/game/models/guns.js` by `tools/guns/pack-guns.mjs`) are
public domain (CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/). No attribution is required; credited anyway.

| Game weapon | File | Source pack | Author | License |
| --- | --- | --- | --- | --- |
| Pistol | `q-guns50-pistol-1.glb` | 50 Low Poly Guns | Quaternius (quaternius.com) | CC0 1.0 |
| Revolver | `q-guns50-revolver-5.glb` | 50 Low Poly Guns | Quaternius | CC0 1.0 |
| SMG (compact, two hands on the grip) | `k-weapon-uzi.glb` | Weapon Pack | Kenney (kenney.nl) | CC0 1.0 |
| Assault rifle | `q-guns50-assaultrifle-2.glb` | 50 Low Poly Guns | Quaternius | CC0 1.0 |
| Shotgun | `q-guns50-shotgun-2.glb` | 50 Low Poly Guns | Quaternius | CC0 1.0 |
| Sniper rifle | `q-guns50-sniperrifle-1.glb` | 50 Low Poly Guns | Quaternius | CC0 1.0 |
| Rocket launcher | `k-weapon-rocketlauncher.glb` | Weapon Pack | Kenney (kenney.nl) | CC0 1.0 |

The files were taken as published in the CC0 collection https://github.com/Touhid-HZ/shooter-asset-library (its LICENSE
states the models come from Kenney and Quaternius CC0 packs). Changes: reoriented, rescaled, colours lifted, the
launcher recoloured olive, the compact SMG blued, packed to int16/int8 buffers. The holsters and slings are built in code (src/game/holsters.js).

## Hands on the gun (R15.6)

The hands that hold the guns (`assets/models/hands/left.glb`, `right.glb`, posed by `tools/hands/pose-hands.mjs` into
`src/game/models/hands.js`) are the generic hand from the WebXR Input Profiles assets (npm `@webxr-input-profiles/assets`
1.0.20, `dist/profiles/generic-hand`), (c) Amazon.com, Inc. or its affiliates, MIT License; the full licence text is in
`assets/models/hands/LICENSE-webxr-input-profiles.md`. Changes: each finger joint curled round each gun's grip and
foregrip, skinned and baked to int16 buffers.

## Baseball bat (R15.7)

The bat (`src/game/models/bat.js`, `public/tex/weapons/bat-diff.webp`, `bat-nor.webp`, packed by `tools/bat/pack-bat.py`)
is the "Baseball Bat" photoscan by Enrique Martin on Poly Haven (https://polyhaven.com/a/baseball_bat), CC0 1.0. Taken
from the CC0 mirror https://github.com/zuujis-cc0/polyhaven-models-leisure (commit bb924159d456d825d56e81ca0efd769db1e504d2),
1k files, SHA-256:

- `baseball_bat_1k.gltf` a55e57c03f986a82713c4751e6e6372d39b5f25eee9bbd31576b62bbebe0fa59
- `baseball_bat.bin` 884a4120d81c38e9370861f21c36a6fb3e53ad0d72eb0833ce9f9b9853e5199b
- `baseball_bat_diff_1k.jpg` b542dc267c1b6abf8fcc3e864976be0269baaff2c00d1c98e58a60631ab6559a
- `baseball_bat_nor_gl_1k.jpg` 1fc254147dc4caca617e7d92b526820b5cb4a299e9d4f254e71565814cc44337

Changes: turned so the handle runs through the gun hand, packed to float32 / int8 / uint16 buffers, the two maps
re-encoded to 512 px WebP. The two hands on its handle are the same generic hand as above, curled round it.

## Leather gear (R15.8)

The thigh holsters, thigh bands, drop straps and slings (built in code in `src/game/holsters.js`) take their leather
grain and brass from two ambientCG materials, public domain (CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/).
No attribution is required; credited anyway. They were taken from the zuujis-cc0 GitHub mirrors of ambientCG
(https://github.com/zuujis-cc0/ambientcg-materials-leather and https://github.com/zuujis-cc0/ambientcg-materials-metal)
and packed by `tools/leather/pack-leather.py`, which checks each file's SHA-256 before using it.

| Material | Source page | Files used (1K-JPG) | SHA-256 | Game file |
| --- | --- | --- | --- | --- |
| Leather022 | https://ambientcg.com/a/Leather022 | `Leather022_1K-JPG_Color.jpg` | `f5322a2bb7c5852fcbfb1d11d39a8c3786bb80055ed661bec76959047261c5ce` | `public/tex/weapons/leather-col.webp` |
| Leather022 | https://ambientcg.com/a/Leather022 | `Leather022_1K-JPG_NormalGL.jpg` | `2800e3a74d90e26631b0fe821db9f124a065d9d1cf5abede7964cefa571aedee` | `public/tex/weapons/leather-nor.webp` |
| Leather022 | https://ambientcg.com/a/Leather022 | `Leather022_1K-JPG_Roughness.jpg` (its mean only, 0.6) | `37aae497e38ed84bf1d271ef71cc14a081f3c33bae7a07f720132f34dab6cb80` | none (a number in the code) |
| Metal008 (aged brass) | https://ambientcg.com/a/Metal008 | `Metal008_1K-JPG_Color.jpg` | `89e08ccdd93901f03556b37d6361e39dee1ce614b13a10a13c73030ba6375c59` | `public/tex/weapons/brass-col.webp` |
| Metal008 (aged brass) | https://ambientcg.com/a/Metal008 | `Metal008_1K-JPG_Roughness.jpg` (its mean only, about 0.25) | `29009aec9ca06b0e7a5699e1e78dd65f16583aeb12d6d597c6324ec50bf23c51` | none (a number in the code) |

Changes: resized (leather 512 px, brass 128 px) and saved as WebP; the two colour maps turned into neutral grey detail
round a mean of 200 (the leather's very faint grain raised 8x, the brass 1.5x) and tinted back to brown leather and aged
brass in the game. The stitching, welts, buckles, keepers, rivets and sling rings are modelled in code.
