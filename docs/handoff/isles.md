# Stage 41 Islands Handoff (`41.2` Stub)

Standalone geometry, collision layout, and far-LOD modules for **Gull Rock**, **the Wreck**, and the shared
**`far-lod`** helper. No live world files (`water.js`, `map-edge.js`, `world-plan.js`) were modified on this
branch so `41.1` (`A-sea`) can finish expanding `SEA_MARGIN` without merge conflicts.

## Modules

- **`src/game/isles/far-lod.js`**
  - Exports `ISLE_LOD_DIST = 300`, `distXZ(ax, az, bx, bz)`, `countGroupStats(group)`, and `createIsleLod(...)`.
  - Starts in `"far"` mode (`farGroup.visible = true`, `nearGroup.visible = false`, `active = false`).
  - `update(x, z, { heistActive })` swaps visuals at `distXZ <= lodDist` and returns `"far" | "near"`.
  - Guards/boats/divers stay inactive (`active === false`) until within `lodDist` **or** `heistActive` is `true`.
    When `heistActive` is `true` from afar, entities activate while visuals stay on `farGroup`.
- **`src/game/isles/gull-rock.js`**
  - Exports `GULL_ROCK_SPEC` and `buildGullRock(scene, { center, seaY = 0, lodDist = 300, onActivate, onDeactivate })`.
  - Default center: `{ x: -330, z: 580 }` (~305 m south-southeast of the Lantern Point lighthouse site at
    `(-360, 276)` in `world-plan.js`).
  - Diameter: ~60 m rock mass (`x/z` in `[-30, +30]`) with a solid north bluff (`y = +11 m`), striped lighthouse
    tower, exterior **lamp switch** point, east-side **smugglers' dock** + clear mooring point, and a **9 m wide
    swim-in sea cave** running from the south face (`dz = +26`) into a vaulted chamber (`dz = -8..+6`, clear from
    `y = -4.5` to `y = +4.2`).
  - Exposes `isCaveClear(x, y, z, r = 0.6)`, `isSolid(x, y, z, r = 0)`, `points`, `crateSpots`, `colliders`,
    `spawned: { guards: [], boats: [] }`, `lod`, and `dispose()`.
- **`src/game/isles/wreck.js`**
  - Exports `WRECK_SPEC` and `buildWreck(scene, { center, seaY = 0, depth = 20, lodDist = 300, onActivate, onDeactivate })`.
  - Default center: `{ x: -175, z: 675 }` (midway between Gull Rock `(-330, 580)` and planned Coral Key `(-20, 770)`).
  - Depth: `20 m` below `seaY` (`y = -20` at default `seaY = 0`, within the 15-25 m spec range).
  - Solid outer hull (`hull-bow`, `hull-stern`, `hull-bridge`, strongroom floor/ceiling/port/split starboard walls)
    with a **4.4 m x 4.4 m cut-open strongroom door** facing south/starboard (`+z`).
  - Includes an **air-tank drop line** descending from the floating salvage buoy (`surfaceBuoy` / `winchPoint`)
    straight down to `airTankDrop` right outside the breach.
  - Exposes `isStrongroomClear(x, y, z, r = 0.6)`, `isSolid(x, y, z, r = 0)`, `points`, `lootSpots`, `colliders`,
    `spawned: { guards: [], boats: [], divers: [] }`, `lod`, and `dispose()`.

## Wiring after `41.1` (`A-sea`) merges

1. Ensure `SEA_MARGIN` in `src/game/world-plan.js` covers at least `z >= 750` south and west to `x <= -380` around
   Gull Rock so the map edge does not push boats away from Gull Rock (`(-330, 580)`) or the Wreck (`(-175, 675)`).
2. Pass the world sea surface height `SEA_Y` (`-2.2` in `world-plan.js`) into both builders so sea level, the cave
   tunnel, dock, surface buoy, and wreck depth align with rendered water:
   ```js
   import { SEA_Y } from "./world-plan.js";
   import { buildGullRock } from "./isles/gull-rock.js";
   import { buildWreck } from "./isles/wreck.js";

   const gullRock = buildGullRock(scene, {
     seaY: SEA_Y,
     onActivate: ({ reason }) => { /* hook 41.6 isle-guards / 41.8 sea-1 */ },
     onDeactivate: () => { /* despawn guards & smuggler boat */ },
   });

   const wreck = buildWreck(scene, {
     seaY: SEA_Y,
     onActivate: ({ reason }) => { /* hook 41.6 divers / 41.8 Deep Ledger */ },
     onDeactivate: () => { /* despawn salvage crew & boat */ },
   });
   ```
3. In the frame loop (or coarse 4 Hz LOD tick), call:
   ```js
   gullRock.lod.update(player.x, player.z, { heistActive: isGullRockHeistActive });
   wreck.lod.update(player.x, player.z, { heistActive: isDeepLedgerActive });
   ```
4. Register `gullRock.colliders` and `wreck.colliders` into the city collision index (or query `isSolid` /
   `isCaveClear` / `isStrongroomClear` directly during swim/boat collision checks). Note that `colliders` are already
   in world-space AABB format `{ tag, x0, x1, y0, y1, z0, z1 }`.
5. For `41.8` (*Gull Rock Cache* & *Deep Ledger*), read spawn locations from `GULL_ROCK_SPEC.guardSpawns`,
   `GULL_ROCK_SPEC.boatSpawns`, `WRECK_SPEC.diverSpawns`, and `WRECK_SPEC.boatSpawns` (all local offsets relative
   to `center`, with `atSurface: true` markers using `seaY`).

## Verification

Run the standalone headless gate:

```bash
npm run check:isles
```
