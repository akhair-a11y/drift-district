# City lane: complete map redevelopment (stage 27, new plan)

Owner's spec: message cmsg_01CqXgG77dcF2qxEtxnZq2GRMKJ1p9NtPGUTD66rnAmjwk (Dec 14, 11:12 AM, "Complete City Map Redevelopment", 20 sections).
It replaces the old 4-phase stage 27 (27.1-27.4 are live: road graph `road-net.js`, Sunset Bends, Pine Hollow, Willow
Crescent, Vista Ridge hill, Mirror Lake, `check:map`). Their useful parts are folded into the new master layout.
Refs (feel only, never copy): `/mnt/project-files/drift-district/refs/map-redev-ref-1..3.png`. All names stay original.

## Where things are
- `src/game/world-plan.js`: THE master layout, pure data in metres (x east, z south, north = -z). Land/coast outline,
  shore kinds, hills, flat zones, 13 districts, Mirror Lake, junction nodes, every road (class + width), roundabouts,
  Downtown grid, sites (every place of the game, `keep:` = existing place it hosts, `new:` = added), heliports.
- `src/game/world-layout.js`: pure generator (no three, no randomness): `layoutWorld()` gives road edges (smooth centre
  lines split at junctions, height profiles held to 11% grade, tunnel), `ground(x, z)`, sites, building lots facing
  their roads, Downtown blocks (square = old tower designs, triangles where Harbor Boulevard cuts), trees, roundabouts,
  stats (grid share, crossings without a junction, steepest road, tunnel cover).
- `scripts/plan-preview.mjs` + `scripts/plan-preview.py`: top-down preview of the plan.
  `node scripts/plan-preview.mjs /tmp/plan.json && python3 scripts/plan-preview.py /tmp/plan.json out.png 1600`
- `scripts/map-shot.mjs`: top-down picture of the REAL 3D scene (software raster, headless):
  `node scripts/map-shot.mjs --out file.png --px 1200 --half 480` (960 m across, the before/after scale).
- `scripts/world-inventory.mjs`: lists every place in the current game (special blocks, landmarks, GPS places,
  minigames, lifts, roof pads, helipads, police stations, sections). Output kept in `docs/handoff/city-inventory.md`.
- Pictures: `/mnt/project-files/drift-district/redev/` (before-1.png = city now, master-layout-v1.png, before-after-v1.png).

## Master layout v1 (Dec 14)
About 860 x 820 m of land (old city 656 x 656, so a modest growth), about 9.9 km of paved road (old grid ~19.7 km, so
24 cars / 44 people feel no thinner). Sea south and east, hills north and west.
- DOWNTOWN: the only grid, 4 x 4 blocks of 34 m (old size, old designs drop in), Harbor Boulevard diagonal through
  it to the docks (triangle blocks). Grid = 19% of road length, 17% of built-up land (target <= 25-35%).
- MIDTOWN (Ayan Autos, Race HQ), NORTHGATE (auto mall, gas), EASTRIDGE (Police HQ, Respray, apartments),
  NEON MILE (casino, mall, Sweeney Jeans, DD Arena, 3INCH Punisher + range, amphitheater), MARINA BAY (stadium,
  Hotel Coraline with roof pad, marina), PALMERA BEACH (promenade, pier, courts, parking, 5-arm roundabout),
  SUNSET HEIGHTS (curved streets, cul-de-sacs, Pine Hollow, Willow Crescent, Sunset Bends, precinct, donut plaza),
  MIRROR LAKE PARK (irregular lake, island + footbridge, path loop, stunt park, courts, skatepark),
  VISTA RIDGE (30 m hill, mansions, winding Ridge Road, Summit Observatory + heliport), THE DOCKS (container yard,
  freight yard, tank yard, old warehouse for zombie survival, slalom yard, freight terminal), DRY CREEK (countryside,
  dirt tracks, dirt-bike track, Creek Tunnel through the hills, diner, lookout, farm, hidden ramp), LANTERN POINT.
- Roads: Meridian Avenue (spine N-S), Route 9 (northern bypass highway), Shoreline Drive (coastal, east and south),
  Ridge Road / Vista Drive (hills), Lakeshore Drive loop, Sunset Boulevard, Neon Way, Casino Row, Arena Street,
  Dry Creek Road, Dock Road. Roundabouts at the beach (RB), Sunset (S0), Lakeshore (L0).

## Audit: what is tied to the old 14 x 14 grid (to port)
- Buildings: `02-city-build.js` fills every block by zone (`fillBlock`, `city-districts.js` 34 m designs, LANDMARKS).
- Positions by block centre `bcen()`: 04 vehicles, 08 peds, 13 police HQ/heli, 17 garage/style, 32 maps, 38 wrestling,
  activity-places, gps, gunshop, mg-heli-race, mg-manhunt, mg-obstacle, nature.
- `roadPos` (grid lines): 02, 07 traffic, 12 police, 15 services, city-districts, mg-heli-race, road-net.
- `zoneOf` (district by distance from centre): 02, 19 melee NPCs, 32 maps. `blockIdx`/`bx0`: 08 peds, 32 maps, road-draw.
- Map size `HALF`: 02, 32 maps, 34 edge barrier, 35e HUD, city-kit, falls, map-edge, road-net, waypoint.
- Parked cars: `parking-spots.js` (348 spots, `addParkSpot` / `lotCar`). Street lamps, stop lines: 02 along grid roads.
- Colliders are axis-aligned boxes only (spatial hash); decks are AABB ramps; city-kit rotates in quarter turns.
- Map edge scenery (`map-edge.js`, interiors lane) assumes the square map; edge barrier in `34-vehicle-physics.js`.

## Phases (each on its own branch, all checks, deployed, restore point before the switch)
- R0 Design (done on branch `redev`): plan, generator, preview, audit, inventory. No game change.
- R1 Groundwork, no visible change: central site registry (`world-sites.js`) that every file above reads instead of
  `bcen()`; per-edge road widths; buildings and colliders at any angle (oriented boxes as AABB slices); one global
  `ground(x, z)`; traffic and people take height from road profiles; people walk NET sidewalks; parked cars along NET
  curbs. Old map stays identical (check:map fingerprint unchanged).
- R2 New world behind a switch (`?map=new`, testing only): coast, sea, terrain, roads (markings, sidewalks, junctions,
  roundabouts, tunnel), Downtown blocks, sites, lots with buildings, trees. Real before/after map shots.
  Status (Dec 14): R2.1 done on `redev` (4e0691a): `map-mode.js` (NEWMAP), `world-net.js` (NET + one ground grid,
  roads and site pads levelled into it), `world-build.js` (ground mesh, sea, lake, road ribbons, lots, Downtown
  blocks via the 02 block loop's `worldCells()`), city-kit `frameAt(x, z, angle)` (shapes turned in quadW/triW,
  colliders as a grid of small boxes). R2.2: landmarks turned to their site's face and lifted onto its pad
  (`fillBlock(..., opt)`), garage, spawn and Race HQ moved by site offsets (zero on the old map).
  Test: `node scripts/map-shot.mjs` with `globalThis.DD_NEWMAP = true` set first; old map must stay pixel-identical.
  Not done yet: Dry Creek tunnel shell (ground is cut open there for now), coast barrier, traffic/people on NET.
- R3 Systems on the new world: traffic, police, people, GPS, minimap and full map, spawns, heliports, interiors,
  minigames, edge barrier along the coast; checks moved to the new coordinates; map edge scenery with the interiors lane.
  Status (Dec 14 evening, on `redev`): R3a/R3b/R3c done. Police and services on hills; minimap and full map draw the
  island (`drawIsland`, `MH` = map half-size); HUD shows district names; helipads (main pads + 8 heliports, levelled
  by `freeSpot`/`pad()` in world-layout.js); ground layer order fixed (road asphalt at units 2 under kit ground, lamp
  pools at 0.075); roundabout centre nodes dropped (were unreachable 0-arm junctions); Ayan Autos / Race HQ interiors
  built in old coords and shifted (`makeRoom(..., shift)`); 167 curb spots from NET streets (`worldCurbSpots` in
  world-build.js, used by 24-parked.js); rooftop towers forced in `fillBlock` when `ROOFS[key]` and opt.y is set;
  street props get `by` (ground under them). Both maps: police step round a car they stall behind (12-police.js
  `detourT`), a prop stopped by the moving cap can be hit again (`cool` reset).
  Running checks on the new map: `DD_NEWMAP=1 node scripts/check-X.mjs` (env reaches child boots). Checks that need a
  place on the new map use `scripts/test-spots.mjs` (`straightLane(len)`); garage/props/heli/audio/sounds/hud ported.
  R3d (13b6da8): heli races on new routes (`world-heli.js` heliRoute), Dry Creek tunnel shell, GPS turn rewrite, bank
  lot (site `bank`, 63,-101, for the heist lane), minigame spots turn with their landmark (`landmarkPoint` in
  world-sites.js), activity-places h/y may be functions.
  R3e (after 13b6da8): `world-gps.js` (named sites + lake shore in the GPS list); `scripts/check-world-roads.mjs` = the
  new-map road check (check:roads delegates to it under NEWMAP): every road reachable, bends >= 15 m (lanes/dirt 10),
  grade <= 14%, nothing solid across any road's width (only parked cars in the outer metres), every junction move
  driven at 13 m/s with no stop and no run-off, traffic 120 s on the road. Invisible-wall fixes found by it: Sweeney
  Jeans canopy posts stood on Meridian Avenue (site moved to x 70), coast barrier cut the Shoreline/Marina junction
  (coastPush now ignores road surfaces), lamps on other roads, cul-de-sac circles and roundabouts now block lots,
  Downtown grid streets 12 m, Ridge Road / Willow Crescent / dirt track / Orchard Court reshaped (hairpin junction
  moves), curb parking never at another road's mouth. check:map, check:gps, check:waypoint have NEWMAP branches.
  R3f (on top of main 37395db): precinct site moved to (-30,64) facing north (its cars were boxed in by lots);
  bank (`bank.js` at site("bank")) and tank yard (`tank-yard.js` at site("tankyard"), OWN list in world-build.js)
  stand on their new-map sites; check:city has a NEWMAP branch (every collider against every road + sidewalk);
  flatirons inset 2.4 m, lots keep 1 m apart (`lotClear`), near-square lots built square. Checks that put the player
  at the old middle use `openSpot(len)` (scripts/test-spots.mjs): stance, hands, airgun, scope, movement; ammo and
  flicker use the gun shop and a straight lane; check:edge has `newMapEdge` (standing starts by the shore, runs and
  drives at the coast, sea floor under water) and check:laps runs it under NEWMAP; pursuit/wrestling/tank/tankbattle
  ported. Minigame `roadSpot`/`streetStep` (mg-npc.js) follow road-net on the new map (route cache, open ground
  kept when no road is within 20 m); tank battle spawn spots step in if the nearest road lies past the wall.
  Every check edited in R3 passes on both maps. Then: Police HQ site (260,-48) opens north onto BADGE LANE (a bulb
  off D42); tank yard site (212,-374) west of the docks street (at x 236 it stood across it); royale circles start in
  Downtown/Midtown/Neon Mile on the new map (`NEW_CENTRES` in mg-royale.js); 07-traffic.js unties junction knots
  (`knotT`: the car stuck longest mid-turn past 8 s drives through slower junction cars; found by check-world-roads).
  city-perf (old map) identical to main; new map: fewer draw calls and triangles at every spot, init 4.0 s vs 2.1 s,
  5,959 colliders vs 2,723 (watch in R6). Full sweep: all 79 check:all gates pass with DD_NEWMAP=1 (scripts/tmp-style
  runner: each gate's npm command with the env set, 3 at a time; check:start's first-10-s frame test only passes run
  alone). Sweep fixes: audio (clear street ahead, start height), copnet (open ground east of me), driveby (open level
  stretch), zombies (wave 3+ always gets a brute: its last zombie is one if none came by chance; it was chance only).
  Still open before R4: edge scenery (boats, lighthouse), hp-hotel heliport.
  Known site/road overlaps to fix in R5 (scripts/tmp style scan): stadium, amphitheater, skatepark, tank yard, slalom,
  containers, dirt bike track, stunt ramp sit 4-10 m onto a road edge.
- R4 The switch (done): map-mode.js makes the redeveloped city the default; `?map=old` / `DD_NEWMAP=0` builds the old
  grid city (restore point; every check passed on it before the switch). Before/after full-map shots at the same zoom
  (map-shot.mjs --half 480): drift-district/redev/map-before-old.png and map-after-new.png in the project files.
- R5 District detail, part 1 (branch r5-places): `src/game/world-places.js` builds 20 new places on their sites
  (`buildPlaces(W.sites)` from world-build.js, right after sitePads; a site in `BUILT_PLACES` gets no grey pad). Each
  builder draws in the site's local frame (`frame(S.x,S.z,FACE_R[S.face])`, `kitLift(S.y)`), local +z = the side facing
  the road. Places: stadium, amphi, hotel2 (Hotel Coraline, roof helipad + lift "coraline"), pier (Palmera Pier: deck,
  carousel, surf shack, bait shop), beachcourts, beachlot1/2, marina, lighthouse, skatepark, observatory, warehouse
  (old warehouse), containers, tanks, terminal, dirtbike, ramp, diner (Route 9), lookout2, farm. Sites moved clear of
  roads (world-plan.js: stadium, amphi, beachlot1, marina, skatepark, observatory, warehouse, containers, dirtbike,
  ramp, farm). Sign atlas doubled (1024x2048) for 18 new names (city-kit.js SIGN_LIST; `sigY`).
  Z-fighting rules learned (check:city found 700+ face pairs on the first build): a sign sits 2.5 cm off its board,
  two-sided signs use one board (`twoSign`), rail posts are shared at corners (`POSTS`) and stand 4 cm above the top
  bar, bars are thinner than posts, touching boxes must not share a face (offset by >= 2 cm or butt them end to end).
  Hotel Coraline: roof jump ledge on the west side (check:roofs wants one above 30 m) and a helicopter on its roof
  pad (`ROOF_HELIS` in world-places.js, added to HELIPADS in 04-vehicles.js with `roof: true`, so 04 draws no pad
  of its own). Boats: `col()` keeps a negative bottom for boxes in the water (otherwise the collider is upside down).
  Look check: `node scripts/place-shot.mjs [ids] --out file.png` (each place from its road side, contact sheet).
  R5 part 1 live Dec 14 (main 671e805). Then neon for the night: coral strips up Hotel Coraline's tower and a blue
  line on its podium, pink/blue/gold strips round Palmera Pier's deck edge (glow layer, 2.5 cm off their faces).
  Pools and the lakeside picnic tables moved to stage 28: pools must be swimmable there, and 28.1 reshapes the lake
  shore (channel to the sea), so anything placed on it now would move again.
- R6 polish (started): headless boot 4.4 s -> 2.8 s with the same world to the bit (world-net.js buildWorldGround
  skips road samples, pads and coast edges out of reach; world-layout.js lot placement bins road segments; plan stats
  only when read). Check a speed change with an md5 of the ground grid, sites, lots and colliders (same hash = same
  world). Collider count (6.2k, grid-hashed in 01-city-layout) costs nothing measurable: perf:city new map vs old
  (DD_NEWMAP=0): 484-980 draw calls vs 655-1087, 981k-1211k triangles in view vs 1420k-1627k, step 1.31 ms vs
  1.59 ms, init 3.0 s vs 2.3 s. Stage 27 done after this part; stage 28 (water, swimming, boats) is next in this lane.

## Lanes to coordinate
- R1 touches shared files (04, 07, 08, 12, 13, 32, 34, gps, activity-places, mg-*): other lanes rebase after each merge.
- Minigames batch 2 (zombie survival in the freight yard): register its place through `activity-places.js`; it moves
  to site `warehouse` / `freight` with the switch. Tank battle (stage 25) gets site `tankyard`.
- R4 switch: no other merges while it deploys; every lane rebases after it.

## Dec 15 bug fixes (A-city, branch `fix-junction-ground`, BUGS.md B16 and B17)
- Roads on the ground follow the terrain point by point (`roadMeshes` in world-build.js: `at(u, o)`); a segment is cut
  into 2 m strips (1 m where the ground bends hard) only where the ground bends under it. Junction patches on the
  ground are draped (`groundDisc`). Bridges and decks keep their own height (`onG0/onG1`: the road's height is the
  terrain's at its centre).
- The tunnel's hill is one shaped deck (`addShapedDeck`, decks.js: `fn` surface, `base` solid bottom) matching the
  drawn cap; a 1 m "tunnel approach ground" mesh follows terrainAt round the portals.
- Gate: `check:roadground` (every road point, every junction on a 1 m grid, the tunnel's hill and approaches).
- Cost: asphalt 9.9k -> 38k triangles, +5k approach ground; check:start passes locally.

## A-city branch stack (Dec 15, 16:20Z): merge in this order, one at a time
1. `s28-water` (28.1) LIVE at db6fb79 (14:39Z). 2. `s28-boats` (28.2) LIVE at 70de1a6 (16:07Z).
3. `s29-downtown` (29.1) b90aab1, rebased on main 28d99f3 (package.json: keep main's, add `"check:dense"` and
   `npm run check:dense && ` after check:boats). BLOCKER: check:walls seed 7 fails (body-clip 1.35 m): with downtown's
   new walls the hunter picks other walls, and a car at 90 m/s up the skatepark quarter pipe (world-places.js
   `skatepark()`, park west of Downtown around x -236..-207, z -144..-125, ground 3.9) lands on the 2 m quarter-pipe
   deck straddling its 1 m guard rail (`rail(s*(hw-0.1), ..., 1.8, 1.0)`; colliders y0 3.9 h 5.7 and the rail y0 5.7
   h 6.7, 0.16 m thick). Same colliders exist on main; only the seed's pick changed. Fix idea (A-city lane): give the
   deck's outer edge a thicker solid guard (e.g. a 0.5 m `col()` band from 1.8 to 2.8 m at the deck's outer edge) so the
   body circles are pushed back before reaching the thin rail; rerun `HELICLIP=1 node scripts/qa/wall-hunt.mjs 7 15`.
4. `s29-residential` (29.2) 0198b11 on top of s29-downtown b90aab1.
5. Owner's yes (Dec 15 14:28Z, "Yes, add townhouses"): after 29.2 is live, replace some older Sunset Heights houses on
   a few chosen streets with tighter rows of houses and townhouses (part of stage 29).
Duet credit hit $494 of $500 at 16:15Z, so A-city stopped here; pick up from item 3.
Each needs a rebase on the latest main and green Checks before its merge (COLLAB.md lock steps). Owner questions still
open for 29.2: replace some stage 27 houses with tighter rows? Vista Ridge steeper plots? Eastridge one row OK?
