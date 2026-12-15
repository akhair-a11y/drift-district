# Stage 20: living world (Claude A, lane A-qa)

Spec: `docs/specs/stages-16-17-20-21-world-performance.md`, sections 3 to 6. Parts in order: 20.1 pedestrians,
20.2 traffic, 20.3 police pursuits, 20.4 emergency responses.

## 20.1 pedestrian AI (LIVE, see the LIVE line below)
Code: `src/game/ped-life.js` (new), hooks in `src/game/08-peds.js`, one call in `src/game/10-damage-explosions.js`.
Gate: `check:pedlife` (`scripts/check-ped-life.mjs`, both maps, about 35 s each).

- Light states, no path finding: `lgo` (walk straight to a spot), `lsit`, `lstand` (pose in `p.lpose`: phone, browse,
  chat, gawk, look), `lback` (straight back to where they left the sidewalk, then on the same way: `p.lret`),
  `xwait`/`xcross` (new map: cross the road at a junction when no car is coming; the old map keeps its lights),
  `spar` (two people trade swings with the boxing poses, one goes down, the other walks on).
- Every walk is checked first for walls, water, roads and drops (`clearPath`). A walker who makes no headway gives up.
- Seats: found from colliders once the city is built (a bench is 1.8 x 0.5 x 0.5 m, a bus shelter's back glass
  3.4 x 0.11 x 2.45 m), so new benches and shelters built with the same helpers count with no extra code. Anything
  else can be added with `addPedSpot("bench" | "bus", x, z, ax, az)` (ax, az: along the seat). New map today: 8
  shelters (Downtown) and 10 benches (places; park benches are used from park walks). Stage 29's street benches and
  bus stops will be used as soon as they exist.
- Crashes: traffic knocked into free physics or your car stopping dead: people within 22 m stop and look, the
  closest run. Blasts: `pedAlarm(x, z, 45)` from `explodeAt`.
- Walkers round a parked car: they head for the car's nearest open corner (`steerAround`), and a walker stuck for 3 s
  skips a point, then rejoins the nearest sidewalk, then (out of sight) respawns (`walkStuck`).
- Far walkers (95 m+, out of view) update about every 0.1 s (`farSkip`), same pace.
- At most a quarter of people are stopped at a time; most keep walking. Same people count.
- Old map: benches there have no collider, so only bus shelters are sat in; no park walks or junction crossings.
- Cost measured headless: people update about 0.1 to 0.2 ms a frame (44 people).

Weak spots seen while testing other seeds (HEADLESS_SEED=2..4; the default seed passes): a walker can still get
pinned once in six by a car parked across a sidewalk with a wall beside it; a far walker can fall to 0.7 m/s on
one seed; one CI run (before the chars-menu merge) saw plain walkers wading in the shallow lake edge near
(-227, -64). None reproduce on the default seed now.

LIVE: 2026-12-15 11:38Z on main 4dfcfe7 (check:pedlife in check:all, both maps).

Next: 20.2 traffic AI.
