# Getting into your own car: the 30-50 ms frame (lane A-entryperf)

`npm run check:entry` measures the slowest frame (the game thread's CPU time, `scripts/cpu-time.mjs`) while the player
gets into a car. "own car" read 28-40 ms locally and 48 ms once in CI (limit 45 ms), the other cars 8-20 ms.

Branch `a/entry-perf`. Gate: `check:entry` (limit unchanged, one new assertion below).

## Cause

The holsters (`src/game/holsters.js`) are fitted to the body: `measureBody` walks every body vertex (skinned, in world
space) and `place` rebuilds each holster, sheath and sling against it. Together that's 10-20 ms. `updateCarry` refits
when the body's key (`fitKey`) changes, checked every 0.5 s.

`fitKey` listed every visible mesh on the rig, the arms and head included, while `measureBody` itself skips the rigid
arm and head pieces (`eachBodyPoint`: `!o.isSkinnedMesh && isArmOrHead`). The grip fist (`grip-hands.js`,
`grip-fist`), shown while a hand grips a car door or a gun, is such a piece. So a hand closing on the door handle
changed the key, and the next 0.5 s check refitted every holster: the 10-20 ms landed in the frame the door opened
(entry frame 23 in the check, "open" phase). The fit it produced was identical (the fist is never measured). Any
car, boat or helicopter entry, drawing a gun and an armed crowd member's hands could trigger it; in the check it fell
on the own car, the first entry after start.

Profile of that frame before the fix: `updateCombat` → `updateCarry` 14 ms (`measureBody` 7, `place` 6.4) of 42 ms.

## Fix

`fitKey` skips the same meshes `measureBody` skips (one line), so the key only changes when something the fit reads
changes (an outfit, a body shape, a mode). No other behaviour changes: the fit is the same, it's just not redone.

## The seeded checks: why the branch also touches traffic

three.js gives every new geometry, material and mesh a random uuid (`Math.random`), so each holster rebuild drew
~1,000 numbers from the game's shared seeded stream (`scripts/headless.mjs`). Skipping the pointless refits moves that
stream for everything after it, and a few checks whose default-seed result sits at their line flip:

- check:chase, "1 star at 0,0": police reach you after 44.3 s on main (every seed 1-5 tried, limit 45 s); with only
  the holster fix, 45.7 s on seed 1 (44.3-44.5 on seeds 2-5).
- check:trafficlife, "AI cars stuck inside each other": a real traffic bug that main shows too (seed 5). The
  straight-ahead obstacle cone (`obs` in `updateTrafficAI`) misses a car ahead on a junction curve (the arc turns it away
  from the follower's heading) and one on the curve after a very short road between two junctions (edge e119 on the new
  map, about half a metre of lane): followers reached it at 8-11 m/s with 4-5 m to go and drove into it. Fixed:
  `updateTrafficAI` (07-traffic.js) also follows, by distance along its way, a car on the same junction curve, on the
  road the curve leads to and on that road's curve (`laneLen`). Seeds 1-16 on the new map: main 1 failing of 13 tried,
  with this 1 of 16 (seed 8: a turning car clipping one held at a crossing road's stop line, another case, left as is);
  the old map passes seeds 1-4.
- Tried and dropped: building the holsters on a private random stream (so rebuilds never move the shared one). It
  moved the stream from the first build on and flipped check:services (old map: `spawnService` found no spot in its 30
  random tries and returned null) and check:delivery (the late courier run ended early).

With the holster fix and the traffic fix, check:chase's 0,0 case reads 45.1 s locally (limit 45, unchanged). See the
report on the branch for the current GitHub result.

`check:entry` now also asserts it: a mesh shown or hidden on the arm doesn't refit the holsters (`carryV.gen` stays),
a new mesh on the hips still does. It fails on the old `holsters.js`.

## Before / after (check:entry, own car's slowest frame, thread CPU ms; 4-core box with other workers' checks running)

| run | before median / mean / max | after median / mean / max | own-car fails (> 45 ms) |
| --- | --- | --- | --- |
| 20 runs alone | 31.1 / 34.4 / 51.7 | 24.3 / 25.8 / 36.0 | 3 → 0 |
| 20 runs, 2 at once | 38.5 / 40.5 / 75.8 | 24.0 / 24.7 / 48.0 | 5 → 1 |

Other cars, same runs (after): Bayrunner median 12, Harbor Queen 14-15, Sea Viper 13-16.

## What's left (not entry work)

The own car still reads ~8 ms above the others. That's its spot, not the entry: the frames while walking up to it
cost the same. The start area draws ~1,650 objects a frame (city ~940, nearby people ~690, distant interiors ~110 of
them) against ~370 at the other cars, and allocates about twice as fast (17 young-generation GCs over the entry vs
8). Frames there run 12-20 ms in the headless check (thread CPU moves in 4 ms ticks). Rare outliers under load are the
last major GC of start-up (10-26 ms with its incremental steps) landing a little late. Cutting the start area's draw
count (crowd rigs, culling far interiors) would be its own lane; hiding interiors or the crowd in a quick test was
within the noise here.

Owned boats and helicopters (35.6): entries measured the same way (a boat 12 ms, a helicopter 16-20 ms); no refit ran
during them before or after, and the fix covers them anyway (the trigger was the hand, not the vehicle).
