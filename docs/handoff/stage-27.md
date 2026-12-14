# Stage 27: natural open-world map makeover (city thread)

Owner's spec: the "Drift District — Natural Open-World Map Redesign" message of Dec 13 (25 sections; summary in
`/mnt/project-files/drift-district/roadmap.md`, Stage 27). Sketch and mood references (mood only, keep it original):
`/mnt/project-files/drift-district/refs/map-sketch.svg`, `map-ref-*.png`. Done in four phases, one at a time, each
tested, live and reported before the next. No human play-testing has been done; every check is headless.

**Restore point before stage 27:** branch `restore/before-map-27` (commit `7d370f9`, the edge-stop fix). To go back:
reset main to it, or revert the stage 27 commits.

## Phase 27.1: curved-road support and one test section (live Dec 14)

### What changed
- `src/game/road-net.js` (new): every road as a graph. Nodes are junctions (`gi, gj` set for grid junctions, -1 for
  new ones), edges are polylines (`kind` "grid" or "curve", `len`, `cum`, `minR`). Built once at load from fixed data
  (no randomness), so every player has the same roads. Sections are defined in `sectionDefs()`: the blocks they take
  over, grid junctions / roads they drop, new junctions and cubic-bezier roads. Queries: `pointAt`, `lanePoint`
  (driver's right is +lat), `nearestRoad`, `curveDist`, `gridOpen`, `approachAt`, `inSection`, `sectionOfBlock`,
  `routeBetween` (Dijkstra over edge x direction with turn costs; GPS and police), `distancesTo`, `waysOut`,
  `leaveDir` / `arriveDir`.
- `src/game/road-draw.js` (new): draws each section: filler sidewalk slabs over the dropped grid strips, asphalt
  ribbons and junction discs, centre dashes, edge lines, curbs (all on the ground-order layers, `check:flicker`), then
  houses on lots clear of the curves (2 m margin), trees and street lamps. Seeded with its own rng (27010), so it
  doesn't shift any other block's random city.
- `02-city-build.js`: blocks owned by a section are still built by `fillBlock` (to keep the city's random sequence
  identical everywhere else) but muted: `muteStart` / `muteEnd` switch their colliders off and drop their geometry,
  buildings, props, trees and decks (`kitMute` in `city-kit.js`, `dropPropsFrom` in `street-props.js`). Parked cars
  inside a section are marked `gone`. Signals and lamps skip dropped approaches.
  Shared core change (small): `muteEnd` also takes the muted block's colliders out of `colliders` (still off in the
  spatial hash) and its lot / driveway cars out of `PARK_SPOTS` (`city-designs.js lotCar` makes a parked-car spot
  with a collider since the Blender parked cars; without this, `24-parked.js` switched those colliders back on in the
  middle of a curved road). `road-draw.js dropSpotsOnRoads` leaves out a section house's driveway car that reaches a
  curved road.
- `01-city-layout.js`: builds the network right after `roadPos`; no lane dashes or zebras on dropped roads.
- `city-districts.js`: stop lines only on roads that are still there.
- Traffic (`07-traffic.js`): drives edges, not grid indices: `t.e`, `t.dir` (+1 a to b), `t.s0`/`t.len` (stop line
  to stop line), `t.ne`/`t.ndir` (next road), `t.turn` (0 straight, +-1), `t.gi`/`t.gj`/`t.ax` (signal at the end,
  grid junctions only). Junction moves are the same quadratic curve as before (control point where the two lanes'
  lines meet). Cars slow for bends (`minR`) and turns. Grid roads drive exactly as before.
- Online (`31-online-sync.js`): the host sends `t.e, t.dir, t.ne, t.ndir, seg, s` in the same six slots the grid
  fields used; a guest ignores a car on a road it doesn't have.
- Police and ambulances / fire (`12-police.js planNext`, `15-services.js`): follow a `routeBetween` route, waypoint
  12 m up it (junctions on straight roads, every 2 m on bends); re-planned every 4 waypoints, when the target moves
  20 m or when pushed 15 m off it, never per frame. Services spawn at any network junction.
- GPS / waypoint (`waypoint.js planRoute`): `routeBetween` instead of the grid search.
- People (`08-peds.js`): don't spawn on, cross into or walk a section block's old loop; one knocked into a section
  walks back to the nearest ordinary block.
- Minimap / map (`32-maps.js`): sections drawn (ground + curved roads) and labelled on the big map.

### The test section: SUNSET BENDS (suburb, blocks 5..6 x 11..12)
Grid junction 6,12 is gone with its four roads. An S-bend runs from junction 6,11 north to 6,13 through a new junction
on the bend, and a sweeping side road comes in from junction 5,12 to make a T on the bend (no signal there). Bends are
46 m radius at the tightest. 9 houses, 26 trees, 5 lamps.

### Gates
- `check:roads` (new): network connected, grid intact outside sections, a T in each section, no bend under 40 m;
  nothing solid or parked on a curved road; the player car drives every junction move through each section at 12 and
  20 m/s without stopping or leaving the road; traffic from every curved road drives on through two junctions on the
  road surface; GPS and police routes take the curved road; people stay off the old loops; a guest copies a host's
  car on a curved road exactly.
- `check:laps` now drives every grid road's open stretches (cut short where a section dropped the grid) and includes
  160 standing starts beside the edge barrier.
- `check:city` checks section colliders against the curved roads instead of the old block rules; `check:waypoint`
  accepts any road (curves too).
- Other lanes' gates steadied, not loosened, because the new roads change where traffic is and what it draws from
  the shared dice: `check:props` clears traffic from its test lane before each ram (and times the hit from the test
  object itself), `check:audio` counts 3 stars as seen from the first frame, `check:race` measures the ace over three
  seeds (six races) instead of one.

## Phase 27.2: Sunset Heights' new streets (suburbs)
Three more sections in the suburbs, all from `sections272()` in `road-net.js`:
- **PINE HOLLOW** (north-west corner, blocks 0..1 x 11..13): a lazy S-street north through the trees, a side street
  in from the east crossing it at junction H, and across it, west, a cul-de-sac.
- **WILLOW CRESCENT** (south edge, blocks 2..4 x 0..1): a long crescent dipping toward the beach with a T in from
  the north, and a cul-de-sac off grid junction 3,2.
- **EASTRIDGE** (east side, blocks 11..12 x 3..6): Eastridge Parkway, a long sweeping diagonal from the grid road at
  x 184 to the one at x 276, with two cross streets meeting it square (angled junctions with the grid).

New road kinds in `road-net.js`:
- **split**: `[i, j, i2, j2, f, name]` puts a junction part way along a grid road (`node.split`), so a section road
  can join the grid between grid junctions. The grid road becomes two grid roads; `gridOpen` sees through it, so
  lane paint, `check:laps` and the city dressing still treat it as one road. No signals there (a T).
- **bulb** (cul-de-sac): `{ a, bulb: { stem, r, f }, u }`, one road from node a out along u, a fillet right (radius f),
  round the turning circle (radius r) and back to a; one edge with both ends at a, `e.loop` (island centre and
  radius), one-way (`e.oneway = 1`: round with the island on your left, so on the way out and back you are in the
  street's right-hand lane). `waysOut` / `waysIn` / `routeBetween` and traffic spawning keep to one-way roads.
- Traffic's junction move now aims along the lanes where the move starts and ends (not the road's end direction), so
  it joins bends and turning circles without a heading jump.

Drawing (`road-draw.js`): houses now line each section street first (both sides, set back by how far the lot reaches
toward the road at that angle, varied), then fill the rest on a loose grid with open garden gaps; trees scale with
the section's area (one per ~250 m2); a turning circle gets a round island with a tree and no centre line.

What did not need moving: none of the special places (Ayan Autos, Style Studio, Police HQ, Respray, Race HQ, the
helipads, parks, DD Arena, Donut Plaza, Slalom Yard, Stunt Park) is in these sections, so nothing was relocated in
27.2. They are still defined in one place (`special` in `01-city-layout.js`); move one by editing it there.

Gates changed: `check:roads` (any number of sections; each needs its own junction: a T, an angled crossing or a
cul-de-sac mouth; bends 18 m+ (turning circles 7.5 m+); roads that don't meet keep 14 m between centre lines; each
section's GPS / police probe from `S.probe`; traffic gets 120 s for two junctions, as it may wait at lights;
one-way roads only their way); `check:waypoint` allows 3 more blocks of detour for a route that runs beside a
section, since a section drops through roads.
Frame cost (`perf:city`, against 27.1): draw calls +0 to +5 per view, triangles the same, step time the same.

## Phase 27.3: the natural side: Vista Ridge (a hill) and Mirror Lake (a lakeside park)
Two more sections, from `sections273()` in `road-net.js`:
- **VISTA RIDGE** (south of Downtown, blocks 6..9 x 0..1): a gentle hill, 6 m high with a long flat top, and the
  Vista Ridge road over it: up from grid junction 6,1 in the west (about 10%), along the ridge past five villas and
  the lookout, down the east side in a wide bend to a T part way along the grid road 9,2-10,2 (split node N1).
  Villas (`nature.js villa`): stone terrace sunk into the ground (its sides read as retaining walls, walkable deck on
  top, a wall to cars), glass ground floor, cantilevered upper floor, wood garage, raised pool, glass balustrade to
  the front with a gap and steps. The lookout: a paved flat pad on the north lip facing Downtown, railing with
  returns, three benches, two coin viewers, a stone marker and planters. About 60 trees on the slopes.
- **MIRROR LAKE** (south-west corner, blocks 0..1 x 0..1, junction 1,1 dropped, no roads): a park with an
  elliptical lake (25 x 19 m), a sandy beach ring, a gravel path round it, boulders round three quarters of the
  shore (the north-east, toward the city, is open beach), a wooden pier with rails and a ramp on the west shore, six
  benches facing the water, ~53 trees. The lake is decoration: water is a flat at 5.5 cm, the bed is street level,
  so anyone or anything in it just walks or drives out (no swimming, waves or drowning, as the brief asked).

How the terrain works (`terrain.js`, new):
- A section with `hill: { cx, cz, rx, rz, p, h, pads }` gets a height grid (2 m) over its own rectangle, built once
  at load from fixed numbers: an elliptic mound (flat top inside fraction p), flat pads, and each section road cut
  and filled in (level across the road and 1.5 m shoulders, then a 9 m blend back to the hill). A road's height
  climbs at an even grade from its start node's height to its end node's (node height = third number in `nodes`,
  grid junctions 0), eased over 9 m at each end, and reaches its end height where it leaves the rectangle (4 m in),
  so it meets the flat grid. The grid fades to exactly 0 at the rectangle's edge.
- `terrainAt(x, z)`: 0 outside every hill; inside, the same triangle split as the drawn mesh (so the drawn ground and
  the physics agree). `groundHeightAt` (02-city-build.js) adds it, so every car (own, police, EMS, remote), the
  player, landings, ground tilt and helicopters follow it with no other change.
- Drawing: the hill's ground is one vertex-coloured mesh (`nature.js terrainMesh`, sidewalk depth order) that
  replaces the block slabs (hidden) and the strip fill; road ribbons, paint, curbs and junction discs take the
  terrain height per vertex (`road-draw.js stripGeo` / `disc`). No street lamps on the hill (lamps and their light
  pools are drawn at street level). The park's slabs and strips are tinted park green.
- Traffic: section roads with `noTraffic` (the hill's) are never spawned on or turned into (07-traffic.js
  `startRoad` / `spawnTraffic`); traffic is drawn at street level, so it stays off hills. Same traffic count.
  Police, ambulances and the GPS can use the hill road (they're physics cars and follow the ground).
- Safety nets: a car or a person found below a hill's ground (put down at street level by a spawn, respawn or a
  jump) is lifted onto it (34-vehicle-physics.js, 35b-step-people.js), and a ground step of over 1 m in one frame no
  longer launches a car (it was put there, not driven off a lip).

Shared core touched (small, for the record): `01-city-layout.js addTree` (optional ground y), `02-city-build.js
groundHeightAt` (+ terrain), `07-traffic.js` (noTraffic filter), `34-vehicle-physics.js` and `35b-step-people.js`
(the lift-up net above), `city-kit.js kitLift` (draws a lot lifted onto a hill top; `noFrame` resets it).

Gates: `check:roads` section 7 (new): hill flat at its edge, Downtown and every activity spot flat, hill roads level
side to side and no steeper than 14%, trees neither floating nor buried, every solid on the hill on the ground or on
another solid, no lamp on a slope, a car and a person put under the hill come up and drive / walk off, 90 s of
traffic round the hill with none on its roads, the lake has no low wall inside it, its beach side is open, its bed is
street level and the pier is walkable. The section drives now also fail if the car ever goes below the ground (it
drives every junction move of Vista Ridge both ways, up and down). Parks (no roads) are skipped by the road-only
parts. WILLOW CRESCENT's probe now comes in from the north (the park took the road west of it).
`check:drive` (vehicles lane) was tightened, not loosened: its flat-stretch search now asks the ground at car height
0, so a deck counts (the lake pier sat on its old test strip and the handbrake/reverse runs drove up it). It now
tests at (-288, -200) instead of (-288, -288); every number it gates is unchanged. On main without the pier the search
gives the same spot as before.

Cost: `perf:city` after 27.3: busiest view (heli over the city) 1035 calls / 1621k tris, street views 603-903 calls,
step 2.3 ms, 2059 meshes; traffic and ped counts unchanged. `check:bail` takes ~12 min (also on CI), so give it time.

## Regression rule for every phase (owner's ask Dec 14: "make sure bugs are fixed in the new redone map")
Don't merge a phase unless `check:laps`, `check:roads`, `check:tilt`, `check:flicker`, `check:city` and `check:all`
pass. Known car-stopping spots they cover: the edge barrier (laps: lanes up to the barrier, scraping, head-on,
standing starts), ramps (tilt), parked cars in the curb lane (laps prints them), curved roads and their junctions
(roads). When 27.2 to 27.4 move the edge, the coastline or the outer road, re-point `check:laps` at the new edge road
and keep the standing-start test. See also the QA lane's `/mnt/project-files/drift-district/bugs.md`.

## Phase 27.4: whole-map check (Dec 14, 2026)
What it is: verification of the whole made-over map, plus two small fixes it turned up. No new scenery.
- New gate `check:map` (scripts/check-map.mjs, in check:all and deploy.yml):
  1. Same map on every boot (so every player online stands on the same ground): a second boot in a child process
     must give the same fingerprint of road nodes, roads, ground heights (every 4 m), solids, decks and scenery.
  2. Every minigame start and every GPS place: inside the map; minigame starts flat and outside every solid; a road
     route to and from the Vista Ridge lookout and the Mirror Lake beach (both ways).
  3. Police: 1 star standing at the lookout and at the beach; units must reach you within 45 s (today 21 s and
     11.5 s), never go under the ground, never roll onto their side.
  4. People: 60 s of the city, nobody under the ground, in the lake or wandering on the hill's lots.
  5. Map size 656 m (HALF 328), 24 traffic cars and 44 people, the same as before the makeover (8a731e8).
- GPS: each stage 27 section is now a named GPS place in the "City" group (`gps.js`, the sound/HUD lane's file: a
  four-line loop, nothing else touched). A section can name its spot with `gps: [x, z]` in `sectionDefs()`
  (Vista Ridge: the lookout pad; Mirror Lake: the beach); otherwise its middle. The full map already labels sections.
- Fix in my own gate: `check:roads` part 7 checked "every activity spot flat" against an empty list (the minigames
  register their places only when the activity list is first read). It now registers them first and fails if fewer
  than 5 places are checked.
- Already covered elsewhere (not repeated): police and ambulance waypoints and the GPS through every section, a guest
  copying a host's car on curved roads (`check:roads` 5 and 6), the edge barrier and laps (`check:laps`), flicker
  (`check:flicker`), coplanar faces (`check:city`).
- Frame cost against before the makeover (`perf:city`, 8a731e8 vs 27.3, same machine): draw calls +5 to +11 per
  view (1029 to 1035 in the busiest), triangles the same or lower (1625k to 1621k), city meshes the same (54), step
  time within noise (1.4 to 1.7 ms alone).
- Automated tests only: nobody has play-tested the made-over map by hand.

## Coordination
- Interiors thread is building map-edge coastline scenery: the map size and edge barrier are unchanged in 27.1
  (barrier inner face `HALF - EDGE_IN`). Phases that reshape the outer road must agree the waterfront with it first.
- Activity locations live in central definitions (stage 22 minigames); 27.2+ moves them there, not in code.

## After 27.4 (not in the agreed scope)
27.3 left out, to keep it modest (the brief allows simplifying): a scenic outer coast road (needs the map-edge lane),
a roundabout, street lamps on the hill. Stage 27 is done after 27.4.
Sections are added in `sectionDefs()`; everything above follows them automatically. Peds on curved sidewalks are
still to do (they skip sections for now).
