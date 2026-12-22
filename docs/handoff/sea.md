# The bigger sea (online plan 41.1, lane A-sea)

Owner's words: "The sea grows from a 150 m strip around the city to open water up to about 700 m out ... The sea is
south and east of the land, so that is where it grows ... with deeper water further out. To keep it light: far islands
are drawn as simple shapes until you are within about 300 m ... no new traffic at sea."

## Directions (which signs)

World metres, as in `world-plan.js`: **x runs east, z runs south** (north is -z, the top of the map). The land
(`LAND`) fills `BOUNDS` = x -440..420, z -440..380; the beach and the docks face +z and +x. So **south = +z** and
**east = +x**: the sea grew past `BOUNDS.z1` (380) and `BOUNDS.x1` (420). West (-x) and north (-z) are unchanged.

## How it works

| File | What |
|---|---|
| `src/game/world-plan.js` | `SEA_FAR = { e: 700, s: 700 }` next to `SEA_MARGIN` (150, still the west and north margin). |
| `src/game/01-city-layout.js` | `PLAY` (the outer boundary) on the new map: x -590..1120, z -590..1080 (was -590..570, -590..530). |
| `src/game/sea-far.js` (new) | The far bed (`farBed`, installed into `terrainAt` past the ground grid), `farOut(x, z)`, `seaNearBox()` / `seaBox()`, `buildSeaLook(plan)` (the water at its old size plus the far floor), `SEA_BED` hooks for islands. |
| `src/game/terrain.js` | `setOutsideFn(fn)`: past the ground grid, `terrainAt` asks `fn(x, z, base)` (only points off the grid ask; the mainland never does). |
| `src/game/world-build.js` | Calls `buildSeaLook(plan)` in place of `buildWaterLook(plan, PLAY)` (one line). |
| `src/game/32-maps.js` | `drawSeaBack(g, X, Y)`: the play box in the sea's colour under the map picture, its edge a dashed line; the full map zooms out to 0.42 of its opening scale on the new map (was 0.8) so the whole sea fits. |
| `src/game/35e-step-hud.js` | The minimap calls `drawSeaBack` under its picture (one line). |
| `src/game/world-edge.js` | Comment only: `coastPush` already reads `PLAY`, so the barrier moved out at sea only. |

- **The edge.** Everything that stops you reads `PLAY`: people are clamped to it (05-player, 16-onfoot-falls), cars and
  bikes get `coastPush` (world-edge.js), boats are clamped 4 m inside it (boat.js). Growing `PLAY` on +x and +z moves the
  barrier out there and nowhere else. `map-edge.js` is the old map's scenery (`?map=old`) and was left alone.
- **The bed.** Inside the ground grid (BOUNDS + 40 m) nothing changed. Past it the bed was flat at SEA_Y - 7.5; now
  `farBed`: flat out to `FAR.from` (150 m past BOUNDS, the old edge), then a smooth shelf down to `FAR.deep` (32 m) at
  `FAR.to` (420 m), with a gentle +-1.2 m roll. Depth going out south (x 100): 7.6, 15.1, 28.4, 32.4, 31.4 m at 160,
  250, 350, 450, 650 m. West and north: 7.5 m as before. `waterAt`, swimming, diving, boats (grounding, sinking wrecks)
  and the Coast Guard all read `terrainAt`, so they work out there unchanged.
- **The look.** The depth-shaded water grid stays the size it was (`seaNearBox()` = BOUNDS + SEA_MARGIN, 24 020
  triangles); the existing deep-sea ring plane (+-2500 m, water-look.js) already carries the deep colour over the far
  sea, so the far surface costs nothing new. The far sea floor is one coarse mesh (20 m cells, 10 906 triangles, no
  shadows) round the ground grid, drawn **only while the camera is under the water** (toggled from the water's own
  draw, `floorFor`), so on the mainland and on the surface it adds no draw call.
- **No traffic at sea.** Nothing in 41.1 spawns anything; check:bigsea counts traffic, people, cars and other boats
  out past the old margin after a run (0).

## Islands (41.2-41.5): where they go, in world coordinates

Depths are `SEA_Y - farBed` at the centre today (before the island raises it).

| Place | Centre (x, z) | Plan distance | Depth there | Notes |
|---|---|---|---|---|
| Gull Rock (~60 m) | (-400, 590) | ~300 m south of Lantern Point's shore (z ~290) | 10.6 m | Kept off the west edge (x -590). |
| The wreck (15-25 m deep) | (-180, 690) | between Gull Rock and Coral Key | 22.6 m | Lies on the bed, no island. |
| Coral Key (~180 m) | (40, 780) | ~450 m south of Palmera Beach (z ~330) | 32.7 m | |
| The Anchorage (open water) | (550, 500) | ~350 m south-east of Coral Point (300, 240) | 8.2 m | Moorings only. |
| Saltpan Rig (~80 m platform) | (830, -60) | ~500 m east of the marina shore (x ~320) | 32.4 m | Platform on legs; bed untouched. |
| Kingfisher Island (~350 m) | (780, 740) | ~690 m south-east of Coral Point | 30.9 m | Spans about x 605..955, z 565..915: clear of the Anchorage and the edge. |

How to add one: in the island's own file, `SEA_BED.push((x, z, bed) => ...)` to raise the bed under it (a shelf rising
to the island's beach); register it at module load, before the world is built (the far floor mesh is built once in
`buildSeaLook`). Draw the island far away as a simple shape (41.2 `far-lod.js`), and its own shallow-water look near
it (the far sea's surface is the plain deep ring: no shore foam out there). For the maps, draw it after
`drawSeaBack` (the map picture `mmBg` covers only +-460 m).

## Frame time

`node scripts/sea-perf.mjs --json`, headless (stub WebGL, real three.js renderer: step + city chunks + renderFrame, CPU
only; real GPU time can't be measured in the cloud), seed 1. Routes: the check:start route from the start spot (walk,
get in the car, drive, stop), drives through Downtown, along the beach front, the docks and Sunset Heights, and a
camera pan from the promenade out to sea. (`check:perf` itself is the FPS/ping pill check and has no routes, so these
reuse check:start's start-up and route.) Three runs each, one after another, nothing else running.

Before (untouched `origin/main`, 1ce019d):

| run | median ms | p95 ms | draw calls / frame |
|---|---|---|---|
| 1 | 7.25 | 11.14 | 628 |
| 2 | 7.59 | 10.35 | 628 |
| 3 | 7.57 | 10.79 | 628 |
| **baseline (median of runs)** | **7.57** | **10.79** | **628** |

After (this branch, the bigger sea; same machine, three runs one after another):

| run | median ms | p95 ms | draw calls / frame |
|---|---|---|---|
| 1 | 6.52 | 9.89 | 628 |
| 2 | 7.15 | 10.73 | 628 |
| 3 | 7.24 | 10.13 | 628 |
| **after (median of runs)** | **7.15** (-5.5%) | **10.13** (-6.1%) | **628** (same) |

The machine is shared and its speed drifts by more than 5% over minutes, so the two were also run interleaved
(main, branch, main, branch; main = `origin/main` 61a8485 with this script copied in): main median 6.54 / 6.38, p95
9.92 / 9.69; branch median 6.66 / 6.56, p95 9.08 / 10.03. Branch against main: median +2.3%, p95 -2.5%, draw calls
the same (628) on every route: within 5%, and the mainland draws nothing new. (The far floor is built and drawn only
under water; the water grid didn't grow; the bed hook runs only for points off the ground grid.)

## Gate

`npm run check:bigsea` (`scripts/check-bigsea.mjs`, in `check:all` after `check:water`): the play box (south and east
700 m, west and north unchanged); a speedboat at the wheel sails out to ~696 m south, east and south-east, afloat all the
way, stopped only by the new edge; west and north it still stops at the old edge; the bed (7.5 m near the city and on
the old sides, 31-33 m from 450 m out, deepening going out, the whole far sea wet); swimming 650 m out, diving (oxygen
runs down), coming back up (it fills); the Coast Guard launches and closes on a wanted boat far out, staying on the sea;
nothing spawned at sea; the far floor only under water; the near water grid not grown; the maps' sea box.

## A trap for the islands: new meshes shift the seeded checks

three.js gives every new mesh, geometry and material an id from `Math.random`, which headless.mjs seeds. A mesh built
at load moves every later random number, so every seeded check sees a different city, traffic and people. With the far
floor built at load, `check:trafficlife` (seed 1) failed its crash test; it fails seeds 3 and 4 on `main` too, so the
check is seed-sensitive, not the sea. The floor is now built on the first dive and the boot is random-for-random the
same as `main`. Islands that build meshes at load will shift the seeds the same way: build far shapes lazily (when a
player comes within range) or expect to retune seed-sensitive checks.

## Next steps

- 41.2-41.5: **done** (A-islands): `src/game/isles/isle-world.js` puts every island at the spots above (`SEA_BED`
  hooks, lazy build within 600 m with the shared random numbers untouched, far shapes past 300 m, solid near, the maps).
  See `docs/handoff/isle-world.md`. `check:bigsea`'s routes and samples now keep clear of the islands (`ISLE_REACH`)
  and check the islands are the only dry land out at sea. Still open: their own shallow water / shore foam.
- If the owner wants the far sea to look rougher: the ring's shader already takes `wDepth` (fixed 9); a second, coarser
  depth grid past the near box would give shading out there for one more draw call.
