# Stage 41.5: Saltpan Rig and The Anchorage (Stub)

Two standalone offshore modules built ahead of `41.1` (bigger sea), `41.9` (Anchorage sea heists), and `41.10` (Saltpan Rig heist). Neither module touches `water.js`, `map-edge.js`, `world-plan.js`, or global colliders on import.

## Files

- `src/game/isles/saltpan-rig.js` — `SALTPAN_RIG_SPEC`, `buildSaltpanRig(scene, { center, lodDist, seaY })`
- `src/game/isles/anchorage.js` — `ANCHORAGE_SPEC`, `createAnchorageManager(scene, { center, seaY })`
- `scripts/check-saltpan.mjs` — headless check (`npm run check:saltpan`)

## Placement (after 41.1 merges)

All coordinates are relative to `SEA_Y` (`-2.2` in `world-plan.js`) and configurable via `{ center }`:

- **Saltpan Rig** (`SALTPAN_RIG_SPEC.defaultCenter`): `{ x: 850, z: -40 }` (~500 m east of the docks/east shore, `80 × 80 m` steel platform).
- **The Anchorage** (`ANCHORAGE_SPEC.defaultCenter`): `{ x: 560, z: 500 }` (~368 m south-east of Coral Point `[300, 240]`).
  - `superyacht` mooring offset `(-75, -45)`, heading `0.35 rad`, length `46 m` (*The Anchorage Job*)
  - `freighter` mooring offset `(10, 75)`, heading `-0.22 rad`, length `74 m` (*Iron Tide*)
  - `casino_boat` mooring offset `(90, -30)`, heading `1.05 rad`, length `56 m` (*The Lucky Current*)

## Integration Notes

### Saltpan Rig (`41.10` & `41.1` world build)

```js
import { buildSaltpanRig } from "./isles/saltpan-rig.js";

const rig = buildSaltpanRig(scene, { lodDist: 300 });
// Register rig.colliders with 01-city-layout.js when wiring into the live world.
// Each frame/tick:
rig.updateLod(player.x, player.z, { heistActive: isSaltpanHeistActive });
```

- **LOD swap**: `nearGroup` renders at `distance <= 300 m`; `farGroup` (5 simple box silhouettes) renders beyond `300 m`.
- **Interaction points** (`rig.points`, world space):
  - `serverTerminal` — inside the NE server room cabin (west doorway clear)
  - `craneControls` — beside the SW pedestal crane collider (unobstructed)
  - `helipad` — SE elevated landing pad (`H` mark + 4 amber corner beacons)
  - `boatDock` — west waterline landing dock with stepped stair access to main deck
- **Idle safety**: `rig.guards` is always empty (`guardCount: 0`). Guard waves belong in `41.6` / `41.10`.
- **Cleanup**: call `rig.dispose()` to detach from scene and dispose geometries/materials.

### The Anchorage (`41.9` & `41.1` world build)

```js
import { createAnchorageManager } from "./isles/anchorage.js";

const anchorage = createAnchorageManager(scene);
// Mooring buoys appear faintly in open water; 0 vessels spawn until activated:
const yacht = anchorage.setHeistActive("superyacht", true);
// Register yacht.colliders while active, use yacht.points.{anchorChain,safeRoom,engineRoom,tenderDock}
anchorage.setHeistActive("superyacht", false); // disposes mesh & clears colliders
```

- **Strict lazy spawning**: `superyacht`, `freighter`, and `casino_boat` remain `spawned: false` with zero vessel meshes in the scene until their specific heist calls `setHeistActive(kind, true)`.
- **Vessel interaction points**:
  - `superyacht`: `anchorChain`, `safeRoom`, `engineRoom`, `tenderDock`
  - `freighter`: `bridgeManifest`, `containerRows` (3 rows), `crane`, `bargeDock`
  - `casino_boat`: `mainLounge`, `cashCage`, `keycardDoorA`, `keycardDoorB`, `lowerBoard`
- **Validation**: passing any unknown vessel kind throws `Unknown anchorage vessel kind`.
- **Cleanup**: call `anchorage.dispose()` to tear down all active vessels and mooring buoys.

## Verification

- `npm run check:saltpan`
