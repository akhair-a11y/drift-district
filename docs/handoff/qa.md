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
