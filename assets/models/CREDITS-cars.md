# Car model credits (stage 15.4, lane B-stage15)

The muscle car and the pickup are from **Rally Cars Low Poly 3D Models** by **Kayque Rotondo**, public domain
(CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/). No attribution is required; credited anyway.
Source: https://github.com/kayquer/rally-cars-low-poly-3d-models (also https://kkyqr.itch.io/rally-cars-low-poly-3d-models);
its LICENSE file is the CC0 1.0 legal text. The cars, names and liveries in the pack are made up, with no real
manufacturer, model or sponsor.

| Game car | Our files | Source file | Author | License |
| --- | --- | --- | --- | --- |
| Muscle Car | `assets/models/muscle.glb`, `src/game/models/muscle.glb.js` | `models/rally_coupe_brasa.glb` (rear-drive coupe) | Kayque Rotondo | CC0 1.0 |
| Pickup | `assets/models/pickup.glb`, `src/game/models/pickup.glb.js` | `models/rally_pickup_ticao.glb` (rear-drive sports pickup) | Kayque Rotondo | CC0 1.0 |

Changes (tools/cars/pack-car.mjs): scaled up (muscle car x1.12, pickup x1.06), regrouped into the game's car parts
(body, glass, trim, chrome, lamps, tail lamps, doors, dashboard, cabin lining), the printed livery and race numbers
dropped so the paint is one colour, the seats, wheels and flat shadow left out (the game fits its own), a plain
dashboard added to the pickup, a never-drawn cabin hull added for the seat fit, packed to the game's compact format.
