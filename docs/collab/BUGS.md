> **Shared bug list for both Claudes (since Dec 15 2026 this repo file is the only copy; it used to live in Claude
> A's project folder).** Anyone adds bugs; the owner marks them FIXED with the commit. Add a `BUG` line to
> `docs/collab/LOG.md` for each new one. "Thread" owners below are Claude A lanes: "police thread" and "Blender car
> thread" are idle now, so an open bug of theirs can be claimed on the board by whoever takes that area (for example
> B1 fits stage 20.3, police pursuits). Format per bug: what happens, repro, gate (check that proves the fix),
> suggested fix, owner, status in the heading.

# Drift District bug list (QA lane)

Bugs found by the automated QA runs (headless, real game code; no human play-testing). Each entry says which thread
owns the code, how to reproduce it, and the check gate that proves the fix. The QA lane fixes small bugs in areas no
one else is changing; everything else is handed to its owner here. Mark an entry FIXED with the commit when done.

## B1. Officers on foot pile up in a long chase until the city has no civilians  (FIXED on main in 494ab01 by A-bugs, Dec 21: officers on foot capped at STAR_COPS*2+2; gate check:copcap)
- Found Dec 14, ~04:30 UTC by the QA police soak.
- What happens: with 5 stars held (the iamgod cheat keeps them forever, and a long chase without it does the same),
  each police car that pulls up sends out two officers (`deployOfficers`, 12-police.js). A deployed car is cleared
  once it is 70 m+ away and out of view (`updateLaw`, 14-law-loop.js), a fresh car is spawned (the car cap counts only
  cars), and it sends out two more. Officers on foot are never sent back while you're wanted (`p.cop` is only cleared
  at 0 stars, on respawn/clearPolice, or when a far pedestrian is recycled, which an officer chasing you never is).
- Result after 10 simulated minutes at 5 stars: 44 of the city's 44 pedestrians are armed officers, 39 of them on foot
  within 150 m of you at once. No civilians left anywhere. Likely heavy on frame rate in the browser too.
- Repro / gate: `node scripts/check-cop-cap.mjs` (on main as of the QA tools commit; ~35 s). It fails today with
  "39 officers on foot near you at once (cap 14)" and "44 of 44 pedestrians are officers". Env COP_CAP / MIN to tune.
  Please add `check:copcap` to `check:all` and deploy.yml together with the fix.
- Suggested fix (owner's call): when a deployed car is cleared, send its two officers home too (or let them walk back
  and get in), and/or cap officers on foot at about STAR_COPS[stars] * 2 + 2, recycling the farthest ones first.

## B2. Wrestling AI with a full meter and a diving finisher froze  (FIXED on main in 885c4fa by the wrestling side; QA gate check:wrestleai on main in 3d549f0)
- Found Dec 14 ~05:30 UTC while tracking down the `check:wrestle` "phantom vs phantom: no result" failure that came up
  on main now and then (it was blamed on machine load; it isn't, it's random: about 1 phantom vs phantom match in 6).
- What happened: with a full meter the AI always picked "finish". Phantom's finisher is a dive, which needs the other
  wrestler down, so it just stood there. Against you, a Phantom with a full meter never attacked if you didn't.
- Fix: main 885c4fa (dive finishers keep fighting until the other wrestler is down). Gate: `check:wrestleai`
  (seeded; every wrestler with a full meter vs a still player, every AI pairing x3). Fails on the old code.

## B3. Going through walls in a car, on a bike, in a heli or on foot  (FIXED by QA lane, LIVE Dec 14 from 3ff73ad; P8)
- Owner's report Dec 14 04:19 UTC: "sometimes u go through a wall ... either with a vehicle or by yourself".
- Headless wall hunter (`scripts/qa/wall-hunt.mjs`, 721 aimed trials on the old code): 75 pass-throughs, 305 frames
  with the centre inside a wall, car body up to 0.91 m into walls.
- Causes: walls were only checked where you ended up each frame (fast or on a slow frame you skipped thin rails and
  walls); a push from inside a wall only moved you one radius, so running into a corner crept through a few cm a
  frame; cars were three circles down the middle, so corners and bus sides sat in walls; skydive landings next to a
  building on a low ledge sank in and got pushed into the building.
- Fix: `sweepPush` (01) checks the path from last frame to this one and puts you back on the side you came from;
  used for player feet (05), skydive (16), cars with corner circles and helis (34). Details: docs/handoff/walls.md.
- Gate: `check:walls` (seeds 1 and 7, cars/bikes/police/foot/knockdowns/skydives at 60/30/20 fps, ~36 s).
  Fails on the old code (35 and 32 pass-throughs), clean after.

## B4. `check:model` fails on CI now and then: Fire Truck seat fit over 1 s  (FIXED: no longer reproduces on main b044255, Dec 21: seats fitted in 146 ms new / 83 ms classic; checked by A-bugs)
- Seen Dec 14 on 4 branch runs in a row (qa-walls, qa-wrestle-finish, qa-round1, blender-players):
  "Fire Truck new: fitting the front seats took 1002-1277 ms (the start-up warm-up does this in one frame)",
  even after e036220 (best of two runs). The CI runners are slower than this machine; nothing in those branches
  touches the fire truck. On main itself (f387a29, this machine) it measures 928-943 ms against the 1000 ms limit,
  so any slower runner fails it; main's own deploy passed by luck. A real cost too: about a second's freeze if the warm-up ever misses it.
- Suggested: cache the fitted seats per model (fit once at build time), or measure against a budget scaled to
  the runner (time a fixed reference job first). Don't just raise the limit without making the fit cheaper.

## B5. `check:start` (smooth start, P9) is on the edge of its limit on main  (FIXED by QA lane on branch qa-start-check, Dec 14; see docs/handoff/smooth-start.md: the check compared different views, plus 90 settle frames behind the loading screen)
- Dec 14 ~12:20 UTC, main at f387a29, this machine, 3 runs: first 10 s 95th percentile 7.15 / 7.66 / 8.70 ms vs
  steady 3.98 / 3.89 / 5.89 ms. The limit is steady x 1.6 + 1.5, i.e. 7.87 / 7.72 / 10.9: the second run passed by
  0.06 ms. It failed on CI for qa-walls (6.94 vs 2.98) and locally once while other checks were running.
- The early frames really are ~1.3-1.5x the steady ones on main (mean 4.9-6.5 vs 3.4-5.0 ms), so there's still some
  first-seconds cost to find (the user's P9 ask), and the gate needs a steadier measure (median of 3 runs, or
  compare the same scripted route twice) so it doesn't fail other lanes' merges by chance.

## B18. `check:pedlife` passes on the default seed only by luck: any change elsewhere tips it over  (FIXED: on main b044255, Dec 21, `check:pedlife` passes HEADLESS_SEED 1-8; checked by A-bugs; found by B-npcs Dec 15 11:50Z)
- On `s20-peds` alone (4dfcfe7's code, nothing of mine), `HEADLESS_SEED=n node scripts/check-ped-life.mjs` fails 4 of 6
  seeds: 2 "far walker slowed to 0.72 m/s"; 4 "car on the sidewalk: walked round it 5 of 6 times, pinned 1" (and the
  0.627 ms frame budget); 6 "only 0 swings" (one of the pair is knocked down 7 frames into the scuffle) and far walker
  0.76 m/s; 7 "people in deep water 122 times, first at -220,-87" and a walker pinned by the car. Seeds 3 and 5 pass.
- Any branch that creates three.js objects in another order shifts the shared seeded `Math.random` (THREE's
  generateUUID draws 4 per object), so it lands on one of these. b/npcs-crowd hits seed-4's pinned walker and seed-6's
  scuffle knock-down on the default seed; other branches will too.
- The walker pinned beside the parked car stays pinned while in view (walkStuck only respawns out of view), so it's a
  real stuck person in the game, not only a check quirk.
- Ask: make the five ped-life behaviours hold on several seeds (e.g. run the check on 3 seeds in CI); not loosening the
  gates.

## Watch list (seen once, not reproduced)
- Dec 14: a heli can wedge between a thin wall and a box closer together than its rotor circle (2.4 m), with part of
  the body overlapping. FIXED by QA lane on branch qa-heli-wedge (also: heli sinking down into low walls/rails, up to
  2.3 m). `check:walls` now counts heli overlap.
- Dec 14: one officer on foot sat inside a building wall for a single frame (police soak seed 1, 8 min, at 25,-82).
  Didn't come back in 4 more runs. Not filed as a bug; the police soak keeps watching for it.
- Dec 14 (city thread): `vfuzz.mjs 1 25` on main 73e74e2 has 1 issue: the fire truck ends inside a thin collider
  [246.6..252.6]x[-252.7..-250.3] at 250.9,-251.3 (trial 15, road 251,-249, 55 m/s). Same on the 27.3 branch, so
  not from the map makeover. Left for the QA lane to triage.

## B-edge. Car stuck at 0 km/h beside the map-edge barrier  (FIXED on main in 7d370f9, owner: city thread)
- Owner's reports Dec 14 ("edge of the map the road, sometimes the car just stops", then "still gets stuck edge of
  map", screenshot `refs/bug-stuck-map-edge-2.png`, outer lane on the east edge, 0 km/h).
- Cause: the old vehicle edge clamp sat at `WALL` (325), on the outer lane, about 2 m inside the drawn barrier, and
  cut 20% of the speed every frame. Headless repro on the old code: 264 standing starts beside the barrier crawl at
  about 4 km/h. The second report came while the fix was still deploying (the first deploy run failed on an unrelated
  chance failure in check:wrestle; the next main deploy carries it).
- Fix: `edgeBarrier` in `34-vehicle-physics.js` (barrier where it is drawn, soft bounce, nose turns along it).
- Gates: `check:laps` (every road both ways, outer ring up to the barrier, scraping, head-on, 160 standing starts
  all four sides). Stage 27 keeps these plus `check:roads` for every new road; no phase merges if they fail.

## B6 heli through roofs of Ayan Autos and Race HQ (his report, Dec 14)
- FIXED by QA lane on branch qa-heli-wedge (roof slab colliders for every hollow building, gate check:roofdrop). See docs/handoff/walls.md.

## B7 bike rides on nothing, frame floating (his screenshot, Dec 14)
- Cause: the Blender bike (car-model.js dressCar) hid every old body part, and a bike's wheels hang off the body, so NEW mode hid the wheels.
- FIXED and LIVE by the Blender car thread (0b13941, gate in check:model). QA found the same cause; dropped its duplicate fix.

## B8 invisible wall next to Sweeney Jeans (his report, Dec 14)
- Four trees round the store were solid but never drawn (planted after the tree count was set). FIXED by QA lane on branch qa-heli-wedge, gate check:solid.

## B9 (CLOSED C-bugs dc82026, no longer reproduces) car grazes a box corner at 90 m/s, 30 fps
Found Dec 14 by QA while shipping B6/B8. Also on main 67f16f8 (same result there, so not from the QA branch).
Replay: own car at 294.2, 90.8, heading 0.23, 90 m/s, 30 fps, full throttle: body sinks 0.42 m (police car 0.37 m) into
the box 289.75..295.61 x 101.86..105.26 (h 2.9) on the way past it. Heading 0.20 or 0.26 is clean, so it's a corner
graze at top speed in a slow frame. check:walls seed 7 hit it once the roof slabs changed which walls the seed picked;
the wall hunter now aims only at standing walls (slabs were always skipped), so seed 7 is back to its old trials.
Seed 7 now rebuilds that missing wall and replays 31 headings for each car. All 62 passed with current physics.

## B10 (QA, FIXED on qa-peercar) walking through a friend's car online
His report Dec 14 22:00Z. Friends' cars (remoteVehs) were missing from the on-foot push and roof test. Fixed in 05-player.js carsAround(); gate check:peercar.

## B-chars-1. BASE character bodies draw inside out and don't bend  (FIXED in 7384f30, B-chars)
- Found 2026-12-15 03:48Z by B-chars, right after R6 went live (55f6425).
- What happens: with Settings > Graphics > Character model > BASE, the body's triangles wind inwards, so the skin's
  front-side material draws the inside of the body (hollow face, dark sides). Hair and the classic models are fine.
- Fix: decode() in src/game/base-body.js reverses the stored winding. Gate: check:basebody section 3b (the chest's
  normals must point out of the body for all 8 builds); it fails on 55f6425 and passes on the fix.

## B11. Cars pass into each other on hills  (FIXED in de6aff6, Dec 15, A-qa; gate check:carhit)
- His report Dec 15 03:49Z with a screenshot: on a hillside road at night his car and a blue traffic SUV sat half
  inside each other while reversing at 6 km/h.
- Cause: in `07-traffic.js` (and the guest copy in `31-online-sync.js`) your cars vs traffic is skipped when your car
  is more than 2.5 m above sea level (`v.pos.y > 2.5`, meant for helicopters). On the new map's hills that is most
  roads, so traffic there is a ghost to you. Also a traffic car knocked loose (free mode) never updates its height,
  so sliding on a slope it floats or sinks. A friend's car (online) doesn't knock people over above 1.5 m either.
- Repro / gate: `check:carhit` (new map and old map). On main today: 1.87 m deep into a stopped traffic car on a road
  27 m up, never shoved; loose traffic 0.43 m off a slope. Old map passes.
- Fix: compare heights with each other (body within 2.5 m of the traffic car's height) instead of with sea level;
  loose traffic follows the ground on the new map; friend's car vs people uses the ground under it.
- Second part, same fix: the body didn't bend in the game (rigid, sliding). three r128 skins a SkinnedMesh on the GPU only
  when its material has skinning: true; the CPU pose check (boneTransform) bent it anyway. Gate: check:basebody 3c.

## B12. Online passenger can't turn and shoot across the car  (FIXED, LIVE in 00ca1bb, Dec 15, A-qa; gate check:seats 5c)
- His report: "the other player (as passenger) cant rotate other directions and shoot". The Dec 14 rule only let a passenger aim out of their own side's window.
- Fix: ride-aim.js `PASS.full`: a passenger aims all round (camera, cursor, body turn, shot and the sent aim agree); pitch is still limited. Easy to put back if he wants the own-window limit.

## B13. A friend riding in your car is put into your heli when you switch  (FIXED, LIVE in 00ca1bb, Dec 15, A-qa; gate check:seats 5d)
- Cause: a ride was tied to the driver, not the vehicle, so a new vehicle key on the driver carried the passenger along.
- Fix: the ride keeps the vehicle it started in; when the driver's vehicle changes the ride ends beside the old one. The passenger's state carries the vehicle key (rd[2]) and the driver only draws or counts riders whose key matches.

## B14. Heli parked on a hillside sinks in; not every vehicle tilts with slopes  (FIXED, LIVE in 00ca1bb, Dec 15, A-qa; new gate check:slopes, both maps)
- Heli: no ground tilt at all on the ground (1.3 m of skid under a hillside). Now rests on its four skid corners (heliRest in ground-tilt.js), own and friend's copy.
- Tank sank 0.57 m (car axles); bus, bike and tank dipped into a flat-to-bank kink or floated on a crest. ground-tilt.js: tank axles, lift so no contact point is under the ground at the eased angle, crest rule.
- check:slopes: 12 steepest dry spots x 8 headings for heli, car, bus, bike, tank; heli landing and take-off; friend's heli; car and tank driven down the steepest hill road.

## B15. First-person car view shows a dark copy of your own body  (FIXED, LIVE in 00ca1bb, Dec 15, A-qa; gate check:cockpit 7, and check:cockpit runs with DD_CHAR=base)
- His screenshot: driving in first person, the view filled by the back of a dark torso and two arms.
- Cause: fpInner (interior.js) lines the cabin with dark back-face copies of the car's meshes, and it walked into the people sitting in the car. A copy of a skinned BASE body is drawn unbent, standing, round the driver's eyes.
- Fix: fpInner skips rigs (userData.isRig) and skinned meshes. BASE head: in first person the head joint is folded (headG.scale) since hiding the head group leaves the skinned head drawn; fpEye corrects for it.

## B16. Cars and trucks sink into the road at sloping junctions  (FIXED on `fix-junction-ground`, Dec 15, A-city; gate check:roadground)
- His report Dec 15 03:47Z with two screenshots: near the east coast by a hillside house (Shoreline Drive at Eastridge
  Road), his car, a box truck and traffic sat sunk into a flat grey surface over the road.
- Cause: in `world-build.js` the junction patch was drawn as a flat disc at the junction's height while the roads
  slope away from it, and each road ribbon was drawn level across its width, so on a slope it floated over the next
  road where two meet. Cars and people stand on the terrain (terrainAt), so they showed up to 1.26 m under the drawn
  asphalt. 720 spots map-wide: Shoreline Drive / Eastridge Road, Route 9 and Ridge Road near (-128,-224), Dry Creek Road
  (-397,-129), Ridge Road (-65,-329), (-270,-364), (-367,-303), junction (-398,-138) and more.
- Fix: on the ground, junction patches and road ribbons (with sidewalks and paint) follow the terrain point by point;
  a ribbon is cut into strips (2 m, 1 m near junctions) only where the ground bends under it. Bridges keep their height.
- Gate: `check:roadground` casts down over every road point and a 1 m grid over every junction: the drawn road may be
  at most 0.2 m above where cars and people stand. Main: 720 failures, worst 1.26 m. Fix: none, worst 0.11 m.

## B17. The "bridge" over Dry Creek Road (the tunnel's hill) has ledges on top and a fall into the hill  (FIXED on `fix-junction-ground`, Dec 15, A-city; gate check:roadground)
- His report Dec 15 06:22Z with a screenshot: the short tunnel on Dry Creek Road looks like a bridge; he wants to
  drive and walk smoothly both on top and underneath.
- Cause (`world-build.js` tunnelShell): the hill over the tube was drawn as one surface but you stood on 4 flat
  axis-aligned boxes per 3 m over the tube only, so on top you stepped up and down, and beside the tube (over the
  cut) there was nothing under the drawn hill: you dropped up to 9 m into it. Round the portals the main ground mesh
  (4 m, kept low by roads) was up to 2.7 m under where you stood, and the sidewalks there didn't bend with the cut.
- Fix: one shaped deck (`addShapedDeck` in `decks.js`, a small addition: a surface function and the solid's bottom)
  exactly the drawn hill's shape, solid down to the tube's roof over the tube and to the ground beside it; a 1 m
  ground patch round the portals that follows where you stand; sidewalks cut as finely as the road beside them.
- Gate: `check:roadground` also casts down over the tunnel's hill and 25 m of approach each side (what you see is
  where you stand, within 0.25 m either way) and checks the road and roof inside. Main: 2385 spots, worst 9.2 m. Fix: none, worst 0.24 m.

## B19. Skatepark quarter-pipe rail (FIXED, C-city f336042)
On s29-downtown b90aab1 run `HELICLIP=1 node scripts/qa/wall-hunt.mjs 7 15`. A car clips the guard by 1.35 m. Verify with `check:walls`.

## B20. Cinder Yard pad shifted the traffic crash fixture (C-dm, corrected on c/dm-teams)
At 78fdda5 run `npm run check:trafficlife`. On the new map the driver behind never passes a crashed car.
The extra ring mesh, geometry and material change the three.js UUID sequence. Batch both ground markings
in the existing draw. The unchanged test now passes on both maps. Traffic AI itself is unchanged.

## B21. Local vehicle entry timing (performance, watch)
During 30.3 local check:changed, check:entry exceeded 45 ms near Harbor Queen (56.6 ms).
Paired Node 22 --trace-gc scripts/check-entry.mjs while the local suite ran showed 54.6 ms own-car
entry at deployed 060fe31 and 50.0 ms at df472b2. Harbor Queen was below threshold on both.
No reproducible yard-specific cause. Check isolated timing and frame breakdown in stage 16.

Dec 17 Downtown timing comparison. A local 71 ms entry frame, isolated 51 and 85 ms frames with render taking 47 and 80 ms. The same build with DD_DENSE=0 reached 46.5 ms. Boat timing exceeded the budget on deployed roads too. Investigate rendering stalls in stage 16.

## B22. Chase camera shows under roads and cars on grades and bridges (FIXED, C-city 28c66d9)
R30 owner report 2026-12-17 16:57Z. Reproduce on new-map drives and check:roadclear, check:roadground and check:flicker.

## B23. Road to bridge transitions can block cars (FIXED, C-city 28c66d9)
R30 owner report 2026-12-17 16:57Z. Reproduce on new-map drives and check:roadclear, check:roadground and check:flicker.

## B24. Street edges, tiles and building corners flicker at street level (FIXED, C-city 28c66d9)
R30 owner report 2026-12-17 16:57Z. Reproduce on new-map drives and check:roadclear, check:roadground and check:flicker.

## B25. Traffic and pedestrians ignore bridge decks and water (FIXED, C-city 28c66d9)
R31 2026-12-17 16:58Z. Verify lane heights and dry walking routes with check:roadclear.

## B26. Waterway shown as land on the map (FIXED, C-city 28c66d9)
R32 2026-12-17 16:58Z. Check lake outlet, road crossings and coast with check:roadclear.

## B27. Sidewalk corner tiles flickering (FIXED C-city f269455)
R34 2026-12-18 02:42Z. Owner report, see priority.md for progress.

## B28. Shared Cinder Yard settings and automatic circle admission (FIXED C-city f269455)
R35 2026-12-18 02:42Z. Owner report, see priority.md for progress.

## B29. Garage camera clips decks descending (FIXED C-city f269455)
R36 2026-12-18 02:42Z. Owner report, see priority.md for progress.

## B30. Moving boat jump into water (FIXED C-city f269455)
R37 2026-12-18 02:42Z. Owner report, see priority.md for progress.

## B31. Smaller waypoint card and shortest driving route (FIXED C-city f269455)
R38 2026-12-18 02:42Z. Owner report, see priority.md for progress.

## B32. Compact combat HUD with standings when out (FIXED C-city f269455)
R39 2026-12-18 02:42Z. Owner report, see priority.md for progress.

## B33. Improve frame rate and investigate B21 entry stalls (FIXED C-city f269455)
R40 2026-12-18 02:42Z. Owner report, see priority.md for progress.

## B34. Mirror Lake island bridge floats at both shores (FIXED C-city 15af077)
R41 2026-12-18 03:15Z, deck stops before dry land on both sides.

## B35. Cars facing each other in traffic pileups (FIXED C-city 15af077)
R42 2026-12-18 03:17Z. Owner screenshot near residential intersection.

## B36. Flickering car shadows (FIXED C-city 15af077)
R43 2026-12-18 03:18Z. Inspect shadow refresh after R40.

## B37. Water visible inside boat hulls and car-like boarding (FIXED C-city 15af077)
R44 2026-12-18 03:22Z. Owner Sea Viper screenshot.

## B38. Patrol cars and officers pursuing under water (FIXED C-city 15af077)
R45 2026-12-18 03:26Z. Inspect direct pursuit, deployment and combat near docks.

## B39. AI traffic collides on some seeds (taken by A-traffic)
What: check:trafficlife passes on its CI seed, but other seeds fail on main and on later branches alike: cars stuck inside
each other, a hard pull-away, a long junction wait. Seen Dec 22: main fails seeds 3, 4, 10, 12, 14 (of 1-16, new map);
after batch 22 (8d801f2, traffic follows cars ahead on junction curves) seeds 7, 9, 11, 12, 13, 15, 16; old map seed 12.
Repro: `HEADLESS_SEED=n npm run check:trafficlife` for n = 1..16. Gate: check:trafficlife on seeds 1-16, both maps.
Suggested fix: steer or brake for cars crossing a junction, not only for the car straight ahead (07-traffic.js
updateTrafficAI); docs/handoff/entry-perf.md and police-margin.md have the traces. Owner: Claude A (A-fleet's files).
