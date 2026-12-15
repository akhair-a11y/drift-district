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
