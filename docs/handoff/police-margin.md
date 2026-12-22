# Police first response: real margin on a remote call (lane A-police)

`npm run check:chase` (scripts/check-pursuit.mjs) gives you 1 star standing still in four far corners and fails if the
first police car hasn't found you (within 72 m with line of sight) after 45 s. The south-west corner ("1 star at 0,0",
about -397, -378 on the new map) read 44.3 s on main and 45.1 s once `a/entry-perf` moved the shared seeded random
stream. The limit is unchanged.

Branch `a/police-margin` (on top of `a/entry-perf`).

## Cause

Not traffic, not speed: distance. No station is within 450 m of that corner (Sunset Precinct 574 m in a straight line,
HQ 735 m), so it's a "remote call" (`updateLaw` dispatches after 1 s instead of 7). But the road route from the
precinct's bay is about 1,010 m: east to x = 40, south, the long road west along z = -225, a 136-degree hairpin where it
meets the road down to the corner (-398, -138), and a junction near the end. The car drove it at the response speed
(34 m/s on open road while more than 180 m away) and still needed ~44 s; any traffic at the last junction pushed it over
(the failing run: a car turning across the junction at -372, -300 in second 43; seed 6 read 47.6 s). The other bay
(946 m, more sharp turns) is no better.

## Change

`src/game/police-dispatch.js` `patrolStart(pos, bay)` and `PATROL` (reach 600 m, min 150 m from you, out of view within
245 m, start speed 10 m/s); `src/game/12-police.js` `spawnPolice` uses it.

A remote call's **first** unit (no unit on you yet, no contact yet, no station within 450 m) goes to a cruiser already out
on patrol on the drive the bay car would take: the point 600 m by road from you along that route (or further back toward
the station, every 15 m up to 850 m, until a spot fits). The spot must be on a straight piece of road (not a bend or a
junction), on a road that takes traffic, out of your view and at least 150 m from you, dry, clear of other vehicles and
traffic, and 85 m from any other player online; the car starts in its lane heading your way at 10 m/s. With no such spot,
or when the route is under 660 m, the bay sends the car as before. Later units (and 2-5 star intercepts) are unchanged.

Why it's good gameplay: a far corner of the map waited 44-48 s for a 1-star unit while everywhere else took 22-34 s; now
it takes ~25 s, in line with the rest of town. The car still drives in from 360 m out along real roads, never appears in
view or next to you, and it's the same "unit in the area takes the call" rule the 2+ star intercepts already use
(`interceptRoad`). Old map: unchanged (`patrolStart` is new-map only, like `interceptRoad`).

## Before / after (check:chase, "found you after" in s; default seed = seed 1)

| seed | 0,0 before | 0,0 after | 0,13 b / a | 13,13 b / a | 12,1 b / a |
| --- | --- | --- | --- | --- | --- |
| default (1) | **45.1 FAIL** | 25.7 | 27.5 / 29.0 | 32.7 / 32.7 | 23.0 / 22.3 |
| 2 | 44.5 | 25.4 | 28.9 / 28.9 | 32.7 / 33.6 | 23.1 / 22.3 |
| 3 | 44.3 | 25.4 | 27.5 / 27.5 | 33.6 / 33.6 | 22.3 / 22.3 |
| 4 | 44.3 | 25.4 | 27.5 / 28.9 | 33.6 / 32.7 | 22.3 / 23.1 |
| 5 | 44.3 | 25.4 | 28.9 / 28.9 | 33.6 / 32.7 | 23.2 / 22.3 |
| 6 | **47.6 FAIL** | 25.4 | 27.5 / 30.7 | 32.7 / 33.6 | 23.1 / 23.1 |
| 7 | 44.6 | 25.4 | 28.9 / 28.8 | 32.7 / 32.7 | 23.1 / 23.1 |
| 8 | 44.6 | 25.4 | 28.9 / 27.5 | 32.7 / 33.6 | 23.8 / 24.6 |
| 9 | 44.3 | 25.4 | 28.9 / 27.5 | 32.7 / 33.6 | 23.4 / 22.3 |
| 10 | 44.3 | 25.4 | 27.5 / 28.9 | 33.6 / 32.7 | 22.3 / 23.1 |

Worst case after: 33.6 s (13,13), 11.4 s under the limit; the rest of check:chase (escape, helicopters, rifle, rocket,
outrun, cheat) reads the same. check:policelife, check:law and check:cops print identical output before and after (their
spots are within 450 m of a station).

## Left as is

- The hairpin at (-398, -138): units crawl round it at 2-3 m/s for ~2 s (`policeInput` scales the target speed down with
  the steering error). A floor there would save ~2 s on that one corner; not needed for the margin, so not touched.
- Police drive their route's centre line and don't steer round traffic; at junctions they can clip a turning car.
- check:trafficlife on other seeds: stars are forced to 0 there, so this change can't reach it. Seeds 1-16, new map:
  this branch and its base `a/entry-perf` both fail 7, 9, 11, 12, 13, 15, 16 (pairs stuck inside each other, a hard
  pull-away, a junction wait); main (6134c86) fails 3, 4, 10, 12, 14. Old map: only seed 12 fails (this branch and its base). Seed 1,
  the one CI runs, passes on both maps.
