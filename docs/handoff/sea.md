# Stage 41: the sea, the islands and the sea heists (41.1-41.12)

## Stage 41 in short (41.12, lane A-seagate)

| Part | What's live | Notes | Gate |
| --- | --- | --- | --- |
| 41.1 the bigger sea | open water to 700 m south and east, deeper further out | this file, below | `check:bigsea` |
| 41.2-41.5 the places | Gull Rock, the wreck, Coral Key (its villa for sale), Kingfisher Island, the Saltpan Rig, the Anchorage | `isle-world.md`, `isles.md`, `coral-key.md`, `kingfisher.md`, `saltpan.md` | `check:isleworld`, `check:isles`, `check:coralkey`, `check:kingfisher`, `check:saltpan` |
| 41.6 island guards | Kingfisher's guards in free roam; every sea job's lookouts before its alarm | `isle-guards.md` | `check:isleguards` |
| 41.7 the chain, two-person actions | `sea-chain.js`, `two-person.js` (the jobs use its keycards and its fallback) | `sea-chain.md` | `check:seachain` |
| 41.8 Gull Rock Cache, Deep Ledger | real jobs (smuggler, Rep 3) | `sea-heists.md` | `check:seaheists` |
| 41.9 the Anchorage ships | The Anchorage Job, Iron Tide, The Lucky Current | `anchorage.md` | `check:anchorage` |
| 41.10 rig and barge | Saltpan Rig, Westwater Cut | `anchorage.md` | `check:offshore` |
| 41.11 Kingfisher Island | the big one, night only | `isle-world.md` | `check:kingfisherjob` |
| 41.12 the stage gate | all eight, crews of two to four, pay | below | `check:seaheists` |

All eight jobs are one data list (`src/game/missions/data/sea-jobs.js`, shared with the server through
`catalogue.js`) and one runner (`src/game/missions/sea-jobs.js`: a script of steps per job, per-role tracker lists, the
leader's game runs it, every game draws it). Pay: the job's fee + the run's loot (capped), x1.1 scouted, +25% per extra
member, the crew split, on the server, once.

## The stage gate (41.12): `npm run check:seaheists`

About 4.5 minutes here (`check:all` runs it; `scripts/check-times.json` counts it as 200 s for the CI shards). In order:

1. G-41-8's pure checks of `data/sea-1.js` (unchanged), then the live 41.8 data matches it.
2. The 41.8 live jobs (`scripts/sea-jobs-harness.mjs` `runSeaJobsCheck`, as for the other six): the data, the server
   (crew only, Rep, refusals, the full take split, once), the board, the start circles and rides, a guest alone start
   to finish (every step targeted on the tracker, the two-person parts on the slower fallback, zero API calls), signed
   in with a crew (the bridge pays exactly what the server works out, once), left mid-way (no pay, no cooldown).
3. The gate over all eight (`{ gate: [...] }`), each played by `crewPlay` straight from the job's script: the leader
   (this game) is role A, the partner a peer as role B (on foot, swimming or at the helm of a boat, as the step needs):
   - **stealthy**: every lookout of the job's watch taken out at once the moment they're out (nobody left to find a
     body): no early alarm, the alarm only at the job's own moment; **loud**: the watch's alarm forced the moment it's
     out: the alarm early (`S.early`), the job goes on. Both finish (`ctx.done`, `S.won`). The Saltpan Rig and the
     Westwater Cut have no lookouts (the download brings the waves, the barge crew calls the police): loud by design.
   - **two players**: the first paired press (two-person.js keycards) with one side alone does nothing; both, by two
     players: open, no fallback. The first covered hold (`duo`, Gull Rock's haul) waits while the partner's away and
     runs at full pace with them.
   - **the fallback**: the partner disconnects at the first two-person part: the leader does both halves (the paired
     press on two-person.js's fallback, the hold at 0.55 pace; the cut: the barge slows to 0.55).
   - **pay**: crews of 3 (the leader's 50/30/20 split) and 4 (even) at the full scouted take for every job: the base
     inside the PLAN's range, x1.5 / x1.75, the shares as `computePayoutSplit` works them out, into each wallet, once
     (the same finish again refused); a split giving anyone under 15% refused at the start.
4. `check:anchorage`, `check:offshore` and `check:kingfisherjob` keep running their own jobs' full suites on the same
   harness.

A quick look at the gate alone, for one or more jobs: `runSeaJobsCheck([id], "x", { gate: [ids], gateOnly: true })`.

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

## Frame time, 41.12: the islands loaded vs the baseline

`node scripts/sea-perf.mjs --pairs 3 --busy` (twice, so six pairs): each run a child process, islands **off** (the
baseline: `isle-world.js` `ISLE.BUILD` below zero, nothing ever built, as before 41.2) then **on** (as they are),
alternating, on the mainland routes above; plus, with the islands on, the busiest island scene. "cpu" is this
thread's CPU time per frame (`scripts/cpu-time.mjs`; other programs on the machine don't count), summed over each route;
median and p95 are the wall clock, as in 41.1. Same machine, nothing else running, Dec 22 (this branch on f40091b).

| run | islands off: cpu / median / p95 ms, draw calls | islands on: cpu / median / p95 ms, draw calls |
| --- | --- | --- |
| 1 | 8.45 / 7.67 / 14.80, 677 | 8.90 / 8.32 / 13.87, 678 |
| 2 | 10.36 / 9.05 / 20.25, 677 | 9.57 / 8.99 / 17.16, 678 |
| 3 | 9.30 / 7.84 / 18.31, 677 | 9.33 / 8.01 / 17.02, 678 |
| 4 | 8.17, 677 | 7.42, 678 |
| 5 | 9.04, 677 | 10.06, 678 |
| 6 | 9.39, 677 | 7.85, 678 |
| **median of the six** | **9.17 ms cpu** | **9.12 ms cpu** (-0.5%) |

- Draw calls per frame: 677 -> 678 over the mainland (the beach front +2, Sunset Heights +1, the sea view +3: the far
  shapes in the haze); the start route, Downtown and the docks unchanged.
- Per route the runs swing 10-30% either way (the shared machine), the totals by about 15%; off and on overlap
  completely: the islands cost nothing measurable on the mainland. The 41.1 baseline (7.57 ms median, 628 draw calls,
  `1ce019d`, a different machine day and a smaller city) isn't comparable as a number; the like-for-like baseline is the
  islands-off run of the same code, interleaved.
- **The busy island scene** (`--busy`): on Kingfisher's plateau at night, the island built near, its 10 guards and
  the searchlights out: 9.98 / 9.56 ms cpu a frame (two runs), 548 draw calls; then their alarm (every guard fighting,
  two boats and the helicopter out): 11.12 / 10.37 ms, 577 draw calls. About 1-2 ms over the mainland's average, with
  fewer draw calls than the city: nothing here needed a fix.
- The sea jobs add nothing while no run is on (their places, rides and guards are built only during a run; two more
  start circles on the shore).

