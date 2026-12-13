# Stage 11: city visual overhaul

The owner's spec is roadmap item 11 plus the city section of his "Practical Game Improvement Update" doc: 8 to 12
reusable building designs, distinct districts (Downtown, Midtown, Sunset Heights, Parkside, The Docks), street props,
new landmarks, map labels. Same map size, same traffic and pedestrian counts, performance close to before, keep every
existing special location (Ayan Autos, FEEL BLONDE, Police HQ, Precinct, Respray, Race HQ, Donut Plaza, Slalom Yard,
Stunt Park, heliports, parks, the DD Arena on block 4,6). Original names only, no real brands.
He asked for it to go live in parts. Restore point before any city work: `main` at `c412500` (stage 9 part 2 on main: `103bf2e`).

## Parts
1. **Buildings in every district: checks passed, merging to main now.** Branch `stage-11-city`, commit `a6adafe`.
2. **Plaza, landmarks, park paths, map labels: built, passes `check:city`; goes live after part 1.** Commit `809f11c`.
3. **Street details and stop lines: built, passes `check:city`; goes live after part 2.** Commit `ac84581`.
Each part goes live alone: push the commit to a branch, wait for `checks.yml`, rebase on `main`, fast-forward `main`.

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
1. `git fetch origin && git checkout stage-11-city && git rebase origin/main`, `npm install`, `npm run check:city`.
2. Whichever part is not live yet (see Parts above): run `npm run check:all` and `npm run build`, push the branch,
   wait for `checks.yml`, then fast-forward `main` to that part's commit only (`git push origin <commit>:main`).
3. After the last part: mark item 11 `[x]` with the commit in the roadmap (`/mnt/project-files/drift-district/roadmap.md`
   if you have it), add the changelog entries for parts 2 and 3 in `ARCHITECTURE.md`, delete this file's stale lines.
4. Not part of stage 11 (future tasks): stage 12 (vehicle pass 2) and the doc's sound, vehicle, character, and
   money/jobs sections.

## Not done on purpose
- No road marking for parking bays (the curb cars are placed randomly, bays would not line up).
- The doc's "small sports arena" is the stage 9 DD Arena; the city does not add another.
