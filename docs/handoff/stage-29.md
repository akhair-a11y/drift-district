# Stage 29: city density (owner's spec `docs/specs/stage-29-city-density.md`)

Stage 29 fills the stage 27 map in, district by district, from one development plan. Parts:

| Part | What | State |
|---|---|---|
| 29.1 | Downtown and the commercial streets | on branch `s29-downtown` (this file) |
| 29.2 | Residential neighbourhoods and the luxury hills | not started |
| 29.3 | Entertainment (Neon Mile) and industrial (the Docks) | not started |
| 29.4 | Waterfront (Marina Bay, the beach) and natural areas | not started |
| 29.5 | Roadside details, junctions and roundabouts, final optimisation | not started |

## The plan every part builds from

All stage 29 code is in new files, so the stage can be read, measured and switched off on its own:

- `src/game/dense-plan.js`: the plan. No drawing in it.
  - `PROFILES`: how a kind of frontage is developed: setback from the sidewalk, gap between attached units (0.45 to
    0.5 m: walls never touch, so no z-fighting), units between alleys and the alley width, and the building mix.
    29.1 has `core` (the streets facing Downtown: offices, flats over shops, glass towers, corner blocks) and
    `commercial` (Midtown and Northgate: 1 to 3 storey shops with awnings, cafes, corner stores, flats over shops, a
    few offices). 29.2+ add `residential`, `luxury`, `industrial`, `waterfront` profiles here.
  - `TYPES`: frontage width, depth and minimum depth per building type.
  - `PROFILE_OF`: which district gets which profile.
  - `makeClearMap(W, area)`: a 0.5 m raster of what must stay open, marked in this order (first reason wins):
    water and an 8 m shore; every road with its sidewalks (no sidewalk: a 3 m shoulder); junction mouths and
    roundabouts (+3.5 m); footpaths (+1.5 m); every site (shops, garages, police, minigames: footprint +1 m and a 6 m
    apron on its door side; heliports +8 m); every place anchor in `world-sites.js` (18 m) and landmark (23 m), which
    the minigame starts are set out from; Downtown's blocks; every stage 27 lot (+1.2 m) and its 6 m front yard (its
    door); every collider already built (+0.9 m); every parking spot (4 m). New lots mark themselves, so
    nothing new overlaps.
  - `frontage(M, e, side, profile, pick, accept, out)`: walks one side of a road and lays lots along it, each turned
    to the road with its front on the setback line (on the inside of a bend, where the road comes closest). For each
    spot it tries what `pick` offers, at full, 80% and 65% width, and takes the deepest lot that fits (between the
    type's minimum depth and its full depth). Alleys are left after a row of attached units.
  - Everything comes from hashes of positions (`hash2`) and per-lot seeds: no `Math.random`, so every player builds
    the same streets in any order.
- `src/game/dense-kit.js`: the building templates, all on the city's existing designs (`city-designs.js`:
  `storefront`, `cafe`, `convenience`, `apartment`, `officeTower`, `glassTower`, `hotel`, `parkingGarage`, `lotCar`,
  `solid`) and the city kit's shared materials and merged meshes (`city-kit.js`). Adds the business names (12 new
  fictional signs in the sign atlas, plus the existing ones), a car showroom with a forecourt, a plaza with a
  fountain, and the pocket plaza for a triangle (paving, trees in planters, a bench, a kiosk). Night windows are the
  facade material's emissive windows: no lights added.
- `src/game/dense-downtown.js` (29.1): `buildDowntown291(W)` lays out and draws 29.1, and exports `DENSE` (the lots,
  pocket plazas, the clear map and stats) for `check:dense` and the later parts.
- `scripts/check-dense.mjs` (`npm run check:dense`, in `check:all` and in CI after `check:city`).

Switch the whole stage off for a before/after measurement with `DD_DENSE=0` (headless) or
`globalThis.DD_DENSE = false` before the game loads.

### Hooks in shared files (the only edits outside the new files)

- `src/game/world-build.js`: two lines: `import { buildDowntown291 } from "./dense-downtown.js";` and the call
  `buildDowntown291(W);` right after `buildPlaces(W.sites);` (so every site, lot and place collider is already there
  for the keep-clear raster, and the trees planted after it skip the new buildings).
- `package.json`: the `check:dense` script and `npm run check:dense` in `check:all` after `check:city`.
- `.github/workflows/deploy.yml`: `- run: npm run check:dense` after `check:city`.
- The minimap and full map need no hook: they draw `buildings[]` (each design's `solid()` adds its footprint).

29.2 to 29.5 should add their own `dense-<part>.js` with a `build...(W)` next to the 29.1 call (or one
`buildDense(W)` in `dense-plan.js` calling each part, so world-build.js keeps one line), add their profiles to
`PROFILES` / `PROFILE_OF`, and extend `check-dense.mjs` with their own density numbers.

## 29.1: Downtown and the commercial streets

Where: the box x -110..300, z -270..110 (Downtown's grid, Midtown, Northgate and the ground between their outlines).
Every street side there (streets, avenues and lanes; not Route 9, not the one-way loops, not the tunnel or the
police yard's lane) is walked. Order: the special buildings first (each on its own street if it fits there, else
on the first commercial street with room), then the frontage of every street, both sides.

What it builds:

- 2 to 4 storey shops on the sidewalk line along Park Avenue, Old Mill Road, Garden Street, Meridian Avenue, Lakeshore
  Drive and Northgate's streets, with awnings and named fronts (the names come from a pool: coffee, burgers, grocer,
  clothing, electronics, barber, pharmacy, laundry, gym, arcade, diner, pizza, bakery, 24-hour marts); cafes
- 3 to 5 storey shops on the outer side of Downtown's streets
- a multi-storey car park (decorative; its deck cars are real parked cars) and two pedestrian plazas (fountain,
  trees, benches, bollards). The second car park, the car showroom and the hotel are in the plan but found no spot
  that fits
- pocket plazas in all six triangles Harbor Boulevard cuts out of Downtown's blocks, three with a coffee kiosk
- stage 27 trees that stood where a new building now is are not planted

### What limited 29.1 (owner decision)

The open ground the owner sees round Downtown and in Midtown is mostly **inside the stage 27 site footprints**: every
Downtown block is a functional site (bank, hotel, spire, plaza, parking garage, construction site, mech tower, two
helipad towers) or a stage 27 tower block, and Midtown's and the Downtown ring's frontage is mostly the 34 m squares
of the garage, race HQ, auto mall, gas station, casino, mall and police sites, plus stage 27 lots with their front
yards. The brief keeps every site footprint clear, so 29.1 only builds on what is left: about a third of the street
frontage band in the area was still open before 29.1, and most of that is in districts later parts own (Eastridge,
Neon Mile, Marina Bay, the Docks, the park). Taller Downtown towers (30 to 90 m), a hotel and a car showroom need a
place that is not there yet. Options for the owner:

1. Allow building on the unused margins of chosen sites (for example a row of shops along the back of the auto mall
   or the race HQ site), site by site, keeping each site's door, apron, parking and places.
2. Replace the few stage 27 lots on Midtown's and Northgate's main streets with connected rows.
3. Leave Downtown as it is.

## Measurements (headless; 29.1 at its head commit against the same code with `DD_DENSE=0`)

- `check:dense`: 17 buildings (3 on Downtown's outer streets, 14 on the commercial streets: 11 shops, 3 cafes, 1
  multi-storey car park, 2 plazas), 9 business names, 6 pocket plazas (3 kiosks), 293 new colliders (every one
  drawn, none on a road or sidewalk, none inside an older one), 3 gaps between neighbours (2 walkable, all lead on),
  same layout on a second boot. Draw calls from seven views unchanged; triangles +0.4 to +0.6%.
- `check:city`: 45 city meshes (unchanged), 78159 -> 82815 city triangles (+6.0%), 0 z-fighting faces.
- `perf:city`: colliders 6264 -> 6556; downtownStreet 643 -> 643 calls, 1177k -> 1181k triangles; midtownStreet 720 ->
  723 calls, 1157k -> 1167k; heliOverCity 990 -> 990 calls, 1237k -> 1243k; step about 1 ms either way.
- `check:perf`: about 0.3 us per frame, unchanged. 29.1 lays out and builds in about 150 to 180 ms of the boot.

## Checks whose test spot moved (fixed so they don't depend on the scenery)

- `check:bail`: each speed now starts from the car's own spot (it used to start wherever the empty car rolled to).
- `check:move` and `check:stance`: `openSpot` (`scripts/test-spots.mjs`) takes an optional side clearance and room
  behind (defaults unchanged); check:move asks for room for its 20 m strafe and its back-up, check:stance for its
  hitbox shots from 10 m to the side.
- The run straight ahead of your car where a new game starts (Ayan Autos' east side) is kept open (check:vehsound
  floors it from there), and check:dense checks it.

## Found on the way (not changed)

- Manhunt's start (`mg-manhunt.js`: `site("plaza")` + 9 m) resolves to the old grid's block centre (23, -14), an open
  patch west of Downtown, because `world-sites.js` has no new-map position for `plaza` (only the landmark `lm:7,6`
  is placed at the CENTRAL PLAZA site, 155, -55). 29.1 keeps that spot clear; whether the start should move to the
  plaza is the owner's call.
- `check:vehsound` fails on the base branch too ("your sports car: no crackle when lifting off at speed", with and
  without stage 29; also in CI on `s28-water`): not a 29.1 change.

## Pictures

`/mnt/project-files/drift-district/shots/29.1/` (outside the repo): `before-*.png` from the base commit, `after-*.png`
from this branch, the same views.

## R27 • C-city • c/city-downtown WIP
Rebased the five s29-downtown commits through b90aab1 onto main 5e0325f. Retained all main gates and
added check:dense. First check:dense passed (17 buildings, 6 pocket plazas, no draw call increase in
the sampled views). Added an explicit clear area and collider check for R13, including the Cinder Yard
stand and east pad. Next verify these additions and reproduce B19 on the original and rebased layouts.
Fix the skatepark guard and run seed 7, check:walls, check:changed and build before locking and rebasing.
Only after 29.1 is deployed, bring over 0198b11 above b90aab1. Follow R27, AGENTS.md and COLLAB.md.
- B19 reproduced on b90aab1 and after rebase. The exact trial is car/60/3 on seed 7. After striking a
  street post at 90 m/s the car rebounds over the west deck, dropping astride the low rail. Both decks
  now have solid 2.7 m high backstops. TRACE=car/60/3 HELICLIP=1 node scripts/qa/wall-hunt.mjs 7 4 car 60
  now measures 0.00 m instead of 1.37 m. check:dense includes the fixed starting pose independently
  of the seed and confirms the clear area (peak y 8.51 m, overlap 0.00 m). Build passed.
  Local check:changed and check:walls still running. Check branch Actions before merge.

### C-city Dec 17 recovery, after 489f3ca
Road repairs c/city-roads take priority and hold the merge lock. During the verification window, reproduced the Downtown check:city failure. The B19 backstop trim extended only 1 cm beyond the wall on each axis. A 3 cm overhang clears all 16 close faces, local check:city passed with 87,805 triangles. Previous local check:changed had timing failures entry and boats. Rebase onto deployed roads before Downtown, retain roadclear and dense in package scripts and timings. Verify changed checks, build and GitHub before deploying.
- Roads live 28c66d9, release 49ccc2f. Downtown rebased, retained all 118 gates. Local check:changed on integrated code (before test-only carhit revision) hit B21 entry 71 ms, no threshold changes. Validate latest CI, local dense and build before merging.
- 29.1 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.
