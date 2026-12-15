# QA lane (automated glitch hunting)

A dedicated thread keeps running stress tests against the real game code while the feature threads build. All of it
is headless and automated (no human play-testing). Bugs go to `/mnt/project-files/drift-district/bugs.md` (project
folder) with the owning thread, repro steps and a check gate; small bugs in areas nobody else is changing are fixed
here directly.

## Tools (`scripts/qa/`, not part of check:all; run by hand)
| tool | what it does | typical run |
| --- | --- | --- |
| `monkey.mjs [seed] [min]` | random play through the real key/mouse handlers (move, F in/out/steal/bail, shoot, aim, weapons, stance, explosions, stars, iamgod, time, rain), jumps to points of interest (garage, style studio, gun shop, arena, lifts, rooftop pads, helipads). Watches exceptions, NaN, under the ground, inside walls, out of the map, scene/heap growth, step time. `WARM=1` runs the start-up warm-up first | `WARM=1 node --expose-gc scripts/qa/monkey.mjs 3 20` (~80 s) |
| `vfuzz.mjs [seed] [trials]` | every drivable design at random spots (roads, building walls, map edge) at 8-80 m/s with random controls: NaN, tunnelling into buildings, under the ground, runaway speed, teleports | `node scripts/qa/vfuzz.mjs 1 25` (~3 min) |
| `net-soak.mjs` (+ `net-client.mjs`) | real room server + 4 real clients playing randomly over lagged sockets; the first host leaves halfway, one joins late. Compares what each screen draws for each friend with where they really are, host count, exceptions | `LAT=250 JIT=200 STALL=0.05 SECS=120 node scripts/qa/net-soak.mjs` |
| `police-soak.mjs [seed] [min]` | 5 stars held while you drive round town, go on foot, steal cars: police cars/officers/helis NaN, in buildings, under ground, stuck, counts per minute | `node scripts/qa/police-soak.mjs 4 12` (~50 s) |
| `boom-storm.mjs [cycles]` | 24 cars round a blast, over and over: frame time, wrecks under ground / in buildings / thrown far, leftover objects | `node --expose-gc scripts/qa/boom-storm.mjs 15` |
| `fall-fuzz.mjs [seed] [n]` | heli bails from 15-450 m with random skydive controls, car/bike jump-outs at 8-80 m/s; follows the body until standing | `node scripts/qa/fall-fuzz.mjs 1 40` |
| `race-fuzz.mjs [seed] [n]` | random designs on the raceway: quit, reset spam, stars, blasts, F mid-race; race leftovers, back in the city, rivals gone | `node scripts/qa/race-fuzz.mjs 1 10` |
| `wrestle-fuzz.mjs [seed] [n]` | challenge random wrestlers, mash every key, walk away, stars, blasts; matches end, look/gun/controls back | `node scripts/qa/wrestle-fuzz.mjs 1 10` |
| `wall-hunt.mjs [seed] [n] [what] [fps]` | cars, bikes, police cars, helis, running, knockdowns, skydives into thin rails, posts, walls and corners at 60/30/20 fps: pass-through, centre inside, body sinking in (gate `check:walls`) | `node scripts/qa/wall-hunt.mjs 2 50`; `TRACE=foot/30/0` for one trial |
| `battery.sh [out] [seed]` | runs all of the above 3 at a time, then the online soak, and prints a summary | `bash scripts/qa/battery.sh /tmp/qa/b1 1` (~6 min) |
| `gps-fuzz.mjs` | 4000 random routes (also off-map and inside blocks): exceptions, NaN, off-road points, diagonal legs, long routes, time | `node scripts/qa/gps-fuzz.mjs` |

Notes for reading results: a car spawned outside the boundary wall gets pushed in on its first frame (not a bug);
helicopters may fly to HALF + 150 by design; bailing out of a car above ~55 m/s is WASTED by design; police cars
parked with their officers out (`ai.deployed`) stay put on purpose; headless step-time spikes of 0.3-0.7 s happen only
if the start-up warm-up (`39-warmup.js`) hasn't run, which the browser does on the start screen.

## Log
- Dec 14, round 1 (main at bef11b1/b6e3fe7): check:all passed (52 checks, 17.5 min with fuzzers running alongside).
  Monkey 9 seeds x 4-20 min: no exceptions, no NaN, nobody under the ground or stuck in walls; heap levels off at
  ~52 MB, scene objects return to baseline. Vehicle fuzz 1,300 runs: clean. Online soak (4 clients, up to 450 ms +
  stalls up to 1.5 s, host hand-over, late joiner): no exceptions, never two hosts, friends drawn on average 0.5 m
  from where they are. Explosion storm 15 cycles: worst frame 21 ms, no leftovers. Falls 120 runs: clean. GPS 4000
  routes: clean, worst 2.4 ms.
  Found B1 (officers pile up in long chases until every pedestrian is an officer): handed to the police thread with
  gate `scripts/check-cop-cap.mjs`.
- Dec 14, rounds 2-3 (main at 7d370f9..e641e3b): battery x2 (seeds 1-2) clean apart from one officer inside a wall
  for a single frame (not reproduced in 4 reruns, on bugs.md's watch list). 30-min monkey: heap 65 -> 77 MB, scene
  back near baseline. Online soak 180 s at 300 ms lag, 250 ms jitter, 8% stalls: clean.
- Dec 14, `check:wrestle` "phantom vs phantom: no result" flake traced to the AI (about 1 match in 6, not load):
  full-meter Phantom waited forever (B2). Fixed on main by 885c4fa; QA added the seeded gate `check:wrestleai`.
- Dec 14, P8 walls: wall hunter found pass-throughs at speed / slow frames, creep through walls and corners on
  foot, car corners and bus sides sinking into walls, skydive landings pushed into buildings. Fixed on main in 3ff73ad
  (`docs/handoff/walls.md`), gate `check:walls`.
- Dec 14, landing the walls fix found and fixed four knock-on problems before merge: square box corners stopped cars
  on kerbside props (`check:laps`), officers pinned to a walled lot never got a shot (`check:cops`, also failed on
  main with HEADLESS_SEED=9; officers now walk round for a clear line), sliding along a wall stuck at its end
  (`check:ammo`), and `check:seats` had picked a test car parked inside a block. Two timing gates are on the edge of
  their limits on main and fail other merges by chance: `check:model` fire truck seat fit (bugs.md B4) and
  `check:start` (B5). Re-run those before blaming a branch; compare against main on the same machine.
- Dec 14, check:start (B5) blocking main deploys: it compared the busy start spot with a quieter place (view, not
  start-up); now replays the same route from the same spot. Real part fixed too: the loading screen lets the game run
  90 more frames so the first seconds aren't slower (smooth-start.md). Branch qa-start-check.
- Dec 14, walls fix live (deploy of 3ff73ad passed on re-run; first try failed on B5 by 0.03 ms).
- Dec 14, round 2, heli: with heli overlap counted (`HELICLIP=1`) the hunter found helis sinking down into low walls
  and rails, and wedging into gaps narrower than the rotor circle (up to 2.3 m in). Fixed on branch qa-heli-wedge
  (`docs/handoff/walls.md`, "Heli pass"); `check:walls` now counts helis and adds two heli-only runs.
- Dec 14, round 3: wall hunt seeds 21-32, all kinds (about 5,900 trials). One case: a knockdown slide into a wall
  over a low box sank you into the box for 0.4 s. Fixed on qa-heli-wedge (walls.md); `check:walls` adds it.

- Dec 14 afternoon: his report, heli through the roofs of Ayan Autos and Race HQ. Shared roof slab colliders (addRoofOf) for all 5 hollow buildings, y0 respected in bullets, LOS, traffic, climbing; new gate check:roofdrop (fails on old game). Also a second heli wedge case (gap narrower than the heli, seed 7). check:interiors and check:ammo taught that a roof slab overhead isn't a blocker (same rule they already used for pieces).
- Dec 14 evening: his invisible wall next to Sweeney Jeans: four trees planted after the tree pool's count was set (solid, never drawn). addTree/addBox keep counts current; gate check:solid (invisible solids, solids in road lanes). Map drive sweep: nothing else.
- Dec 14: friend cars online were walk-through (not in vehicles); 05-player carsAround() adds remoteVehs; gate check:peercar.

## B11 cars pass into each other on hills (Dec 15, branch qa-carclip)
- Cause: your-car-vs-traffic was skipped when `v.pos.y > 2.5` (height above sea level). On the new map every hill road is higher than that, so traffic was a ghost. Same test in the guest copy in 31-online-sync.js.
- Fix: compare height difference (`|v.y - t.y| > 2.5`) in 07-traffic.js and 31-online-sync.js; knocked-loose traffic now follows terrainAt on the new map; friend's car vs people uses height above pedGround.
- Gate: check:carhit (both maps): stopped and driving traffic, forwards and reversing, 3 speeds x 3 frame rates; loose traffic stays on the slope; your car vs your parked car.

## B12-B15 owner's batch (Dec 15, branch qa-seats)
- B12 passenger aim all round (ride-aim.js PASS.full; check:seats 5c). B13 ride tied to the vehicle (25-passengers.js riding.veh/key, rd[2] vehicle key, 31-online-sync draws riders only in that vehicle; check:seats 5d).
- B14 slopes: ground-tilt.js restSlope/restLift/heliRest, heli rest in simHeli and the friend copy; gate check:slopes (both maps, ~50 s).
- B15 first person: interior.js fpInner skips people; 35d-step-camera.js folds the BASE head via headG.scale (fpEye divides EYE by it). check:cockpit section 7 + DD_CHAR=base run.
- If B-chars' MakeHuman BASE (b/chars-mh) lands first: rerun check:cockpit; section 7 uses BB.BASE_BUILDS, applyLook gender/build/topType and rig.base.mesh.
- LIVE Dec 15 08:25Z in 00ca1bb (Deploy green). A-qa idle after this; next: auto-pick per docs/ROADMAP.md or owner bugs.
