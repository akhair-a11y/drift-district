# Stage 29: city density (owner's spec `docs/specs/stage-29-city-density.md`)

Stage 29 fills the stage 27 map in, district by district, from one development plan. Parts:

| Part | What | State |
|---|---|---|
| 29.1 | Downtown and the commercial streets | live f336042 |
| 29.2 | Residential neighbourhoods and the luxury hills | live e8b1901 |
| 29.3 | Entertainment (Neon Mile) and industrial (the Docks) | live f3ac2b0 |
| 29.4 | Waterfront (Marina Bay, the beach) and natural areas | live a8b6bd8 |
| 29.5 | Roadside details, junctions and roundabouts, final optimisation | live cb5e61b |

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
  `buildDowntown291(W);` right after `buildPlaces(W.sites);` (29.2 adds the same pair for `buildResidential292(W)`,
  right after the 29.1 call) (so every site, lot and place collider is already there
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

### What limited 29.1 (R33 approved for race HQ only)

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

## R27 verification
29.1 Downtown live f336042. Added 17 buildings and 6 pocket plazas, protected Cinder Yard and kept functional sites clear. B19 skatepark backstops and trim pass the seed 7 replay and city geometry checks. The seed 7 rebound peaked at 8.51 m with zero guard overlap. Local entry and boat timings varied. Keep performance coverage in stage 16. Headless only. Next rebase 0198b11 with R13, B19 and all gates.

R33. After Residential and Sunset Heights, try the race HQ block first. Use the unused site edge, keep driving, race start, doors and parking clear, add pedestrian activity and time-of-day lighting. Compare traffic and performance before expanding. No authorization to reuse other sites.
## 29.2: the residential districts and the luxury hills

Where: Sunset Heights (x -350..40, z 50..272), Eastridge (x 222..386, z -212..42) and Vista Ridge (x -306..216,
z -446..-230). Code: `src/game/dense-residential.js` (`buildResidential292(W)`, exports `RES` for check:dense), hooked
in `world-build.js` right after 29.1. Off with the rest of stage 29: `DD_DENSE=0`.

What it builds:

- Houses on their own plots along Sunset Heights' streets and lanes: a front garden with a path and flower beds, a
  driveway from the garage (single or double) out to the sidewalk, a porch or an L-shaped front wing, picket fence,
  hedge, low wall or an open front, wooden fences or tall hedges round the back and sides, a backyard with a patio
  and table, sometimes a pool or a shed, a mailbox, now and then a parked car on the drive (a real parked car).
  Narrow houses (11 to 12.5 m plots) fill the narrower gaps.
- Second-row houses: where a street's own houses leave room behind them, a house set back about 30 m with its own
  drive out to the street between the houses in front (only where that strip is free and level all the way).
- Townhouse rows (3 to 5 attached homes, each its own colour, door, stoop, canopy and front garden) on Sunset
  Heights' through streets and in Eastridge. Small walk-ups are in the mix but found no spot that fits.
- A play park on each cul-de-sac that has room (swings, a slide tower, benches, trees, a fence with a gate gap):
  Pine Hollow, Sunset Bends, Orchard Court, Bayview Terrace.
- Villas on Vista Ridge: walled plots with pillars and a gate at the drive, a forecourt (a fountain on the big ones),
  Mediterranean or modern houses, a pool terrace with loungers on the view side. Where the hill falls away from the
  road, the plot is a level terrace held up by a stone retaining wall, its top level with the street (you walk and
  drive onto it), with a glass rail along the drop.
- The stage 27 houses in Sunset Heights become plots too: the free and level ground beside and behind each (up to
  4 m to the sides and 14 m back) is fenced in as its garden, with the drive and path carried on to the sidewalk, a
  front fence or hedge with gaps for them, back and side fences, and a pool, patio or tree in the backyard.
- New pieces of fence (and trees) that would reach into anything that stood before (a stage 27 house or its own
  fence, street furniture) or onto a road or sidewalk are left out, drawn and solid alike.

How it is laid out: the same plan as 29.1 (`dense-plan.js`): `PROFILES` `suburb`, `apartments` and `luxury`, new
`TYPES` (`home`, `homeL`, `cottage`, `play`, `townrow`, `walkup`, `villa`, with `wMin`, the narrowest each is
drawn), `PROFILE_OF` for the three districts (29.1's `profileAt` keeps to its own two profiles), and
`markParcels(M, W)` split out of `makeClearMap` (unchanged by default) so 29.2 can lay the plots round the stage 27
lots on a raster without them. The deathmatch ground at (-258, -264), r 48 m, is kept clear. Colliders: a turned
rectangle is a staircase of boxes sliced across its longer world extent, each within 0.3 m of what is drawn.

### Numbers (headless, against the base commit 1a82fe6, which has 29.1)

- `check:dense`: 21 new plots (7 houses, 2 of them second-row, 6 narrow houses, 2 townhouse rows, 4 play parks, 2
  villas) and 37 stage 27 houses given plots, 43 new trees; 3632 new colliders (every one drawn, none on a road or
  sidewalk, none inside an older one); every plot, drive and stage 27 plot clear of roads, junctions, sites, other
  lots and their doors, parking, places, GPS spots and the deathmatch ground; 62 doors and places walked out to a
  road on foot, all reachable; the same layout on a second boot. 29.1 unchanged (17 buildings, 6 pocket plazas).
- City triangles 82815 -> 92945 (+12%); city meshes 45 (unchanged); colliders 6556 -> 10144.
- Street-level views in the three districts: draw calls unchanged (Eastridge +1), triangles +0.3 to +1.4%.
- `perf:city`: sunsetStreet 491 -> 490 calls, 1012k -> 1020k triangles; heliOverCity 1243k -> 1253k; step about
  1.1 ms either way. Step with the player on foot in Sunset Heights 0.75 to 0.78 ms -> 0.75 to 0.86 ms, on Vista
  Ridge 0.58 to 0.65 -> 0.58 to 0.65 ms (noise). 29.2 lays out and builds in about 450 to 550 ms of the boot (boot
  about 2.4 s -> 2.9 s).

### What limited 29.2 (owner decision)

The street frontage in Sunset Heights is mostly taken by the 43 stage 27 houses with their 6 m front yards; the
gaps between them are mostly narrower than a house plot, and the land behind them is too shallow for a second row
in most places. So 29.2 gives those houses proper plots and fills the gaps it can, rather than adding many new
houses. Vista Ridge's frontage is mostly the 17 stage 27 mansions (on slopes of 5 to 17 m, too steep to fence in),
the observatory and other sites, and roads that climb (no level frontage). Eastridge is already built up. Options:

1. Let 29.2 replace stage 27 houses on chosen streets with tighter rows of plots (houses, townhouses, walk-ups).
2. Allow plots on steeper ground on Vista Ridge (split-level villas into the slope, with steps and garages in the
   retaining wall; the code for it was tried and left out for lack of a free uphill spot).
3. Leave it as it is.

### Pictures

`/mnt/project-files/drift-district/shots/29.2/` (outside the repo): `before-*.png` from the base commit, `after-*.png`
from this branch, the same 14 views (3 aerials, 11 street-level), plus `after-lot-*` and `after-wrap-*` close-ups of
each kind of plot.

## 29.2 shipped
29.2 Residential live e8b1901. Added 21 plots including parks, townhouse rows and villas, plus yards for 37 existing homes. All 64 access tests and the B19 rebound passed, Cinder Yard clearance preserved. Tested headlessly. Next replace selected older homes in Sunset Heights as approved, then R33.

## R27 Sunset Heights
Sunset Heights live d3a8212. Converted 10 older homes to 31 townhouses on Meridian Avenue, Orchard Court and Sunset Boulevard. Shared front gardens leave all 85 tested routes open, including each new front door. Next R33, preserve the western approach to race HQ at x -28 z -30. Candidate counters in the north and south strips around z -44 and -16.

## R33 recovery, Dec 17
Race HQ now has two walk-up storefronts using its north and south strips, leaving the western driveway open. Original signs use the last 48 pixels of the existing atlas above the lamp strip. Each has one reservable destination, a return route to the sidewalk and interruption cleanup. Apex Coffee has a lit counter all night, Split Time Tires accepts customers by day. Scenery and pedestrian behavior only, no transactions.
- check:frontage passed daylight visits (7 and 11 seconds), return to sidewalk, occupancy, night lighting and hours, parking clearance and real car access. Removed a coincident tire and shutter face after check:city flagged it. check:city passed. Extra sign slots now preserve all old names. check:changed, build, race and trafficlife running, verify CI before deployment.
- Against d3a8212 on this machine, same 995 draw calls and 432 shadow calls looking east from (-44,1.7,-30), visible geometry 1665k to 1666k, two new solid boxes. Single city-perf runs 2.669 vs 2.973 ms per step. Compare steady-state timings before wider use. Keep other functional site margins clear. Next 29.3 entertainment and industry, then 29.5, defer 29.4 until coast work per R27.
- R33 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-18 15:32Z R33 live 50fac4b. Apex Coffee and Split Time Tires at Race HQ receive daytime customers. The café stays lit and open at night. The race start, driveway and parking remain open. The counters are scenery with pedestrian visits only. Deploy and stable confirmed. Next 29.3.
B21 comparison with both other local suites paused, Node 22. Previous 15af077 own car 67.5 ms and Bayrunner 62.0 ms. Pilot 50fac4b own car 40.0 ms and Bayrunner 75.7 ms. Both CI suites passed. Keep tracking the timing variance. No GPU benchmark.

## 29.3 Neon Mile and the Docks
C-city on c/city-districts in /tmp/districts. All work through 50fac4b live. Shared city-kit street facades, lit marquees, warehouse aprons and walk-through freight aisles. Deterministic street plots via makeClearMap. Added direct checks for district site access, signs, freight passages, alley reach, repeatability and two performance views. The first city test caught nearly square shop walls and two tree conflicts. Aligned these facades with the grid and reserve the future trees before layout. check:city now detects zero conflicting faces. See /tmp/d293dense2, /tmp/d293changed and Actions before releasing. R13 reserve intact. The storefronts and sheds are scenery. Next 29.5, 29.4 after coast work.

11 shops, 7 open container yards, 4 warehouses. Marquee light bands share the existing glow material. Changed the cargo yard guide stripes to the existing ground layer after the mesh budget detected one extra paint batch. Check:changed running, verify final dense, city, build and full CI before release.
- 29.3 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

15:50Z. check:dense passed with 51 meshes on and off, +0.3% triangles in both new views and one extra Dock Road call. check:solid detected the steep warehouse ridges above the eaves on the rotated plots. Limit the four new industrial metal roof rises to 0.55 m while preserving the old designs and their random sequence. Check /tmp/d293solid and GitHub.

2026-12-18 16:04Z 29.3 live f3ac2b0. Neon Mile has 11 new storefronts with lit marquees. The Docks have four warehouses and seven open freight passages. These are decorative exteriors batched with existing city geometry. Deploy and stable confirmed. Next 29.5.

## 29.5 street detail and optimisation
Resuming C-city in /tmp/streets, c/city-streets. Stage 29.4 still waits for coast. The previous island loop tried to find the centres in NET even though the graph explicitly skips them. All three islands now use WORLD.roundabouts, with planted beds and a central sculpture at terrain height. Checked all major junction arms and marked 141 level pedestrian crossing approaches at the existing pedestrian inset. Avoided adding new navigation links. Keep existing shortcuts including the seven new freight passages.
Layout: test shoreline edges by scanline against the same 8m buffer. Paired snapshots of stage 29.3 and scanline version before adding gardens matched placement and collider hash 1586735749. Local 29.1/29.2 setup 319/758 to 206/477ms. Visible root matrix refresh before reflection visibility changes, shadow pass unchanged every frame. In 7 batches of 25 after warmup the median matrix pass went from 0.87 to 0.63ms. No GPU FPS claim. B21 local entry spikes still seen. See /tmp/s2results, /tmp/s295changed, /tmp/s295ci and latest Actions. Next 20.3 bring over cf61179 preserving shoreline, then 20.4, 28.3–4, 29.4. Check owner queue R27.
- 29.5 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

Resume on c/city-resume after R49. The hidden-root graphics optimisation is already live in 601533b. d8800f4 failed Tank Battle because a delayed chain explosion hit the winner on the results screen. Dismount at the gate instead. Solo and friend battles now pass with a new gate and overlay assertion. The local network soak now supplies private room storage and reports large gaps. Check GitHub, local changed checks and deployment before marking this live.
- 29.5 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-18 20:50Z 29.5 live cb5e61b. All three roundabouts have gardens, 141 level pedestrian crossing approaches are marked, and hidden render groups and shoreline planning cost less. 29.4 waits for coast work. Deploy and stable confirmed. Next 20.3.

## 29.4 C-city waterfront
13 new dry waterfront sites spanning the lake, channel, coast, marina and docks. Three cottages, ten public stops, beach promenade, three picnic shelters, dune grass, rails and palms. Reuse existing parking, boat slips, pier and hotel identity. City batching, pedestrian counter visits, GPS icons, food category. check:waterfront validates 39 solid footprints, all ten counters and GPS entrances. check:map passed 400 routes on first pass, rerun with final Food category. No browser captures per owner. Recovery on c/city-waterfront in /tmp/waterfront. See /tmp/wflocklog, /tmp/wfci, /tmp/wfbuild and /tmp/wfchanged. Follow COLLAB before deployment. Next 21 per R27.
- 29.4 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.
- GitHub check:city caught five overlapping sill backs on 344ba1b. Moved sills 9 cm outward, check:city now clean. Watch /tmp/wfci2 and /tmp/wfchanged2.

2026-12-19 17:27Z 29.4 live a8b6bd8. Waterfront destinations and food GPS filter, beach cottages, boardwalk and picnic shelters. Existing city batches, paths and counter visits. Deploy, stable and seed 7 simulation confirmed. Next 21.
