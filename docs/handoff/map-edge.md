# Map edge: the world past the city (owner's ask, Dec 14, 2026)

His words: "edge of map add more graphics, like not just block wall, add piers, beach, water past the map, rocks and
water past and other random stuff, but its a invisible boundary so you cant go past it, but it looks more realistic and
continued map but blocked".

## What's there (all in `src/game/map-edge.js`, built from `02-city-build.js`)
- **South (sea):** sea wall and railing, steps down to a sand beach (dry sand, wet sand, then water), palms, umbrellas,
  loungers, towels, lifeguard towers, a volleyball net; an amusement pier (arcade, cafe, a turning Ferris wheel) and a
  fishing pier; moored sailboats and motorboats, buoys; a freighter crossing far out.
- **East (harbour):** sea wall with rock revetment, a container quay with two gantry cranes and a docked ship, a rock
  breakwater out to a striped lighthouse whose beam sweeps at night.
- **North (land):** green hills with pine forest up their slopes, power line pylons with sagging wires, a radio mast with
  a red light, a water tower, the north road closed at the edge ("ROAD CLOSED" barrier) and a fence.
- **West (land):** desert with mesas and buttes, cacti, scrub, boulders, a closed desert highway, a billboard
  ("DRIFT FM 99.1 · ALL NIGHT", original), six turning wind turbines.
- **Corners:** rocky headlands at the south-west and north-east where sea meets land.
- **Edge line:** bollards on the sea sides, guardrail on the land sides, inner face at HALF - 0.95 = `EDGE_IN` in
  34-vehicle-physics.js, where cars stop (check:edge keeps them together; replaces the old striped
  barrier block in `02-city-build.js`).
- **Ground and water:** `L.ground` (the outskirts ring) is reshaped into a coloured height grid (sea floor, beach, land,
  road beds flat), still with the city hole and under 4.5 m so `check:flicker` holds. The sea is one plane with its own
  shader (waves, fresnel sky from the fog colour, sun glint, shore foam, fog).

## Rules it keeps
- **Scenery only.** No colliders past HALF; the stop at the edge belongs to the city lane (the `WALL = HALF - 3` clamps
  in 05-player, 16-onfoot-falls, 34-vehicle-physics, 07-traffic, 08-peds, and its soft push-back). Agreed with the
  city thread on Dec 14. Nothing of the edge reaches into |x|,|z| < HALF - 1.
- **Same online:** its own seeded random (`_s = 0x5eed1e`, reset on build), so every player gets the same coast. The
  moving parts run from the game clock.
- **Cost:** about 50 meshes, all static parts merged per side; plants and rocks are instanced in ~330 m patches, each
  culled on its own and hidden past the fog (`EDGE.far`, checked in `stepEdge`). No shadows cast. Below Ultra the
  plants and rocks thin out (pines to 45%, the rest 55%) and the water drops its fine detail. Headless measure
  (`npm run perf:city`, not real FPS; main a7f9deb before / after): draw calls 547 to 590 (downtown street), 978 to
  1021 (helicopter), triangles about +250k to +280k per view (about 22%), no change in shadow calls or triangles,
  step 1.28 to 1.09 ms. `stepEdge` about 20 to 30 microseconds a frame. Real GPU FPS can't be measured here.

## Tuning
- Coast shape: `edgeInfo` (which sides are sea, harbour, north) and `beachH` / `harbourH`; `WL` water level -2.2.
- Detail: `setDetail` counts; `CHUNK` patch size; the hide distance is fog far + 40 m.
- Pier, quay, roads: `PIER`, `QUAY`, `ROADS` near the top of the file.

## Gate
`npm run check:edge` (`scripts/check-edge.mjs`, in `check:all` and `deploy.yml`): every side's parts, nothing inside the
square, no colliders past the edge, on foot and a car at 35 m/s still stop inside, ground hole and heights, sea floor /
land / beach, boats bob and wheel and turbines turn, beam on at night and off by day, detail follows Ultra, far patches
hidden, the edge line stands where cars stop, mesh and triangle budgets, step cost.

## Restore point
The main commit this was rebased on (see the ARCHITECTURE changelog entry).
