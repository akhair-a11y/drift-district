# Kingfisher Island (`41.4` stub)

Status: standalone stub in `src/game/isles/kingfisher.js` with headless gate `scripts/check-kingfisher.mjs` (`npm run check:kingfisher`). Not yet placed in the live world — waiting on `41.1` (bigger sea), `41.2` (`far-lod.js`), `41.6` (island guards), and `41.11` (Kingfisher heist).

## API
- `KINGFISHER_SPEC`: island metadata, `diameter: 350`, `radius: 175`, `defaultCenter: { x: 760, z: 700 }` (~650 m SE of mainland SE shore `300, 240`), `lodDist: 300`, `elevations`, `idleSpawns` (all 0), and local-space `pois`.
- `buildKingfisherIsland(scene, { center, lodDist = 300 })`:
  - Returns `{ spec, nearGroup, farGroup, colliders, interactions, patrolPoints, updateLod, dispose }`.
  - `farGroup`: 4 low-poly silhouette meshes (island mound, mansion block, radio mast spike, helipad cap).
  - `nearGroup`: terraced island, mansion + colonnade + pool, subterranean vault shell below the mansion with entry stair/shaft, 3 dock berths (`dock-berth-1` sub berth, `dock-berth-2` main berth, `dock-berth-3` escape jetty), helipad with H markings & beacons, 4 guard towers with searchlight cones & sniper perches, generator shack, lattice radio mast + shack, and coastal palms.
  - `updateLod(x, z, { heistActive, blackout })`: self-contained `"far" | "near"` switcher matching the `41.2` `far-lod.js` contract. Keeps heavy dressing strictly within `lodDist` (300 m) even while `heistActive` is true; `blackout: true` hides searchlight cones when near.
  - Idle state spawns **zero** NPCs, boats, or helicopters.

## Wiring after `41.1` merges
1. Pick the final `{ x, z }` inside the new 700 m SE sea extent (default `{ x: 760, z: 700 }` keeps the whole 350 m footprint spanning `x: 585..935`, `z: 525..875`, clear of mainland `BOUNDS` and inside `BOUNDS + 700`).
2. Call `buildKingfisherIsland(scene, { center })` from the island loader (or register its `farGroup`/`nearGroup` with `src/game/isles/far-lod.js` once `41.2` is live — the `"far" | "near"` contract matches directly).
3. Push each entry in `colliders` into `01-city-layout.js` via `addCollider(c.x0, c.x1, c.z0, c.z1, c.h, c.y0)`.
4. Hook island ground height queries (or walk-on terrace slabs) for `beach` (`0.0`), `midTerrace` (`5.5`), `mansionPlateau` (`11.0`), and `vaultFloor` (`3.0`).
5. Add Kingfisher Island's silhouette to the map / minimap.

## Wiring for `41.6` (island guards) & `41.11` (big heist)
- Patrol routes: `patrolPoints` groups waypoints under `mansion-courtyard`, `docks-perimeter`, `helipad-watch`, `power-radio-ridge`, and `tower-perches` (elevated sniper/watchtower spots).
- Searchlights: each tower mesh group contains `kf-<towerId>-searchlight` (pivot) and `kf-<towerId>-lightcone` (listed in `nearGroup.userData.searchlights`). Pass `{ blackout: true }` to `updateLod` after the compound generator is blown.
- Preps & finale interactions (`interactions`):
  - `generator` (`plant-charge`, `prep: "blackout"`)
  - `radioMast` (`sabotage-or-intel`, `prep: "guard-rotation"` — cutting the mast delays the alarm)
  - `vaultEntry` (`enter-vault`, descends from mansion basement into the subterranean vault below)
  - `vaultPanelInside` & `vaultBreakerOutside` (cross-paired `action: "two-person-swap"` points for `41.7` `two-person.js` / `41.11`)
  - `dock-berth-1` (`sub-berth`), `dock-berth-2` (`main-berth`), `dock-berth-3` (`escape-jetty`), and `helipadEscape` (`escape-heli`).
