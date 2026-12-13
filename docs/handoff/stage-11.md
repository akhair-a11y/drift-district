# Stage 11: city visual overhaul

The owner's spec is roadmap item 11 plus the city section of his "Practical Game Improvement Update" doc: 8 to 12
reusable building designs, distinct districts (Downtown, Midtown, Sunset Heights, Parkside, The Docks), street props,
new landmarks, map labels. Same map size, same traffic and pedestrian counts, performance close to before, keep every
existing special location (Ayan Autos, FEEL BLONDE, Police HQ, Precinct, Respray, Race HQ, Donut Plaza, Slalom Yard,
Stunt Park, heliports, parks, the DD Arena on block 4,6). Original names only, no real brands.
He asked for it to go live in parts. Restore point before any city work: `main` at `c412500` (stage 9 part 2 on main: `103bf2e`).

## Parts
1. **Buildings in every district: live** (commit `a6adafe`, restore point before it `103bf2e`).
2. **Plaza, landmarks, park paths, map labels: live** (commit `809f11c`).
3. **Street details and stop lines: live** (commit `ac84581`). Stage 11 is finished.
Each part went live alone: branch, `checks.yml`, rebase on `main`, fast-forward `main` to that part's commit.

## How the city code works
- `src/game/city-kit.js`: a merged-mesh kit. Shapes (`box`, `cbox`, `flat`, `sign`, `gable`, `cyl`, `disc`, `slab`) are
  drawn into a few shared materials and merged per map chunk (3x3) at `kitFinish`. Layers: `facade` (window atlas,
  patterns `office`, `apt`, `shop`, `house`, `ind`), `solid` (`trim`, `metal`, `glass` are surfaces of one material via a
  per-vertex `surf` attribute), `ground`, `paint`, `sign` (`glow` = lamp light, same atlas), `street` (street furniture:
  no shadows, hidden beyond 230 m). `d*` layers are the same meshes. Faces are wound from their normals automatically.
- Drawing happens in a local frame: `frame(ox, oz, r)`, r = quarter turns, local +z is the front (the street).
- `src/game/city-designs.js`: designs drawn in a lot frame (lot centre, +z front): officeTower, glassTower, apartment,
  storefront, cafe, convenience, house, modernHouse, warehouse, hotel, parkingGarage, bank; whole-block landmarks
  (plaza, dealership, mall, gasStation, construction, mansion, courtsPark, freightYard) that stay 2.4 m inside the
  block; `parkPaths`; `curbEdge` (street furniture, edge frame: +z to the road, items between z -1.05 and -0.1).
  `solid()` adds a collider marked `city` and a minimap footprint.
- `src/game/city-districts.js`: `fillBlock` (which designs per district, lots 1/2/4 per block, its own seeded random
  `crnd` so the city is identical for every player), `LANDMARKS` (block "i,j" -> design and map label; 32-maps.js
  draws the labels), `parkBlock`, `curbs`, `stopLines`.
- `02-city-build.js` calls `kitInit`, `fillBlock` per district block, `parkBlock` on park blocks, `stopLines`, `kitFinish`.
  The arena block (special "arena") matches no branch, so nothing is built there. Night windows: `cityLights` in
  `03-time-weather.js`; culling: `updateCity` in `36-main-loop.js`.

## Checks and numbers
- `npm run check:city`: no inside-out faces, consistent geometry, no city wall on a road or in the band the
  pedestrians walk (1.5 m inside the block edge, +-0.4), nothing on special blocks, buildings under 125 m, every
  downtown/midtown/docks block built, budget (60 meshes, 260k triangles).
- `npm run perf:city`: draw calls and triangles from six spots. Before the city work: 333 to 624 calls,
  856k to 891k triangles. With all three parts: 371 to 671 calls, about 970k to 1050k triangles, same step time.

## Next steps for a fresh session
- Stage 11 is done. Not part of it (future tasks): stage 12 (vehicle pass 2) and the improvement doc's sound, vehicle,
  character, and money/jobs sections. To change the city, edit `city-designs.js` / `city-districts.js`, then run
  `npm run check:city` and `npm run perf:city` before the full `npm run check:all`.

## Not done on purpose
- No road marking for parking bays (the curb cars are placed randomly, bays would not line up).
- The doc's "small sports arena" is the stage 9 DD Arena; the city does not add another.

## Fixes after stage 11 (Dec 13, his reports)
1. **Game stuck the first time you get into a car: fixed, live Dec 13** (commit 9383a8d).
   Cause: seat fitting per vehicle design (60-130 ms) on first entry, the raceway built on the spot the first time you
   drove near Race HQ (300-400 ms), shaders compiling on first sight. `src/game/39-warmup.js` does it all in the
   first frames after start-up; `npm run check:entry` guards it (also a deploy gate).
   Known, left alone: a back seat that doesn't fit (own car, supercar) takes 2-3 s to rule out, which only happens
   when a friend asks for a ride online (`rideSeats` in `25-passengers.js`). A cap on the search in `seat-fit.js`
   would fix it, but changes check:fit results, so it needs its own careful pass.
2. **Glitchy building walls (his screenshot: Sunset Heights modern house): fixed on branch `fix-building-walls`**
   (merged when checks pass). Cause: z-fighting, faces drawn in the same place. `box()` in city-kit.js read `faces`/`sides`
   as world directions while designs meant the lot's front/back, so turned lots drew walls over glass. Now local.
   Plus many coplanar overlaps in city-designs.js (see ARCHITECTURE changelog). `check:city` now scans the whole city
   and every design turned 4 ways (`scripts/city-overlaps.mjs`). Not done: ground flats stacked 0.5-1 cm apart.
   If a new design flickers: run `npm run check:city`, it prints where.
