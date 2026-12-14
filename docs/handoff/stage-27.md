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

## Regression rule for every phase (owner's ask Dec 14: "make sure bugs are fixed in the new redone map")
Don't merge a phase unless `check:laps`, `check:roads`, `check:tilt`, `check:flicker`, `check:city` and `check:all`
pass. Known car-stopping spots they cover: the edge barrier (laps: lanes up to the barrier, scraping, head-on,
standing starts), ramps (tilt), parked cars in the curb lane (laps prints them), curved roads and their junctions
(roads). When 27.2 to 27.4 move the edge, the coastline or the outer road, re-point `check:laps` at the new edge road
and keep the standing-start test. See also the QA lane's `/mnt/project-files/drift-district/bugs.md`.

## Coordination
- Interiors thread is building map-edge coastline scenery: the map size and edge barrier are unchanged in 27.1
  (barrier inner face `HALF - EDGE_IN`). Phases that reshape the outer road must agree the waterfront with it first.
- Activity locations live in central definitions (stage 22 minigames); 27.2+ moves them there, not in code.

## Next (27.3 and 27.4)
27.3: terrain (gentle hills), the hillside neighbourhood with its winding road and viewpoints, a bigger park, a small
lake or waterfront, a scenic outer road (agree the coast with the map-edge lane first), maybe a roundabout. 27.4: the
whole-map check (every relocated place, traffic, police, people, online, GPS / map, performance). Same map size, traffic and ped counts, frame cost.
Sections are added in `sectionDefs()`; everything above follows them automatically. Peds on curved sidewalks are
still to do (they skip sections for now).
