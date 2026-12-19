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

## 20.2 traffic AI (LIVE, see the LIVE line below)

Code: `src/game/traffic-life.js` (logic) + hook lines in `src/game/07-traffic.js` (marked "stage 20.2"). Gate:
`npm run check:trafficlife` (`scripts/check-traffic-life.mjs`, both maps, about 15 s each).

- Following: `follow()` keeps about a 1.2 s gap to the car ahead and matches its speed; closing the gap is gentle
  (never more than about 3.5 m/s below current speed from the gap rule). The old bumper rule `(ahead - gap) * 1.4`
  stays as the hard limit, so emergencies still stop short.
- Speed: `smoothSpeed()` brakes at once (5, or 9 m/s² in an emergency) and eases into pulling away (about 0.75 s to
  the full 2.6 m/s²).
- Crashes: `slowForCrash()` slows drivers to about 5 to 9 m/s when a car in free mode (crashed, knocked loose) is up
  to 40 m ahead and near their lane; the existing overtake gets them past.
- Junctions: before the stop line a driver waits if the road it turns onto has a stopped car at its start
  (`junctionFull`, up to 20 s) or a car from another road is crossing the junction (`junctionBusy`, up to 6 s, held
  2.5 m back so a turning car can get round its nose). It only starts waiting where it can stop at about 4 m/s².
  Cars from the same road follow each other in; straight-on cars from opposite sides pass each other.
- Knots: the existing knot rule (a car stuck mid-junction 8 s goes on through slow cars there) now also counts cars
  sitting at a stop line, which untied a head-on lock at two very close junctions.
- Back on the road: `rejoinRoad()` in 07-traffic.js (with `tryRejoin()`): a free car at rest 4 s, not wrecked, not
  burning, damage under 95, driver alive, not a bike, within 7 m of a lane and facing its way (about 20 degrees if a
  player could see, 50 if not), drives on; `t.off` eases it back into the middle of the lane. Not while your car is
  within 6.5 m or you are within 4 m on foot.
- Stuck for good: `t.stuckT` (AI car slower than 0.3 m/s) over 30 s, more than 60 m from every player and out of
  sight: respawned elsewhere (`stuckForGood`).
- Old map lights are unchanged; the new map has no signals (a city job if wanted).
- Also fixed in 08-peds.js: `respawnPed` wrote each try into `p.pos`, so a respawn that found no spot left the
  person at a random sidewalk with their old route; they walked off across the map in a straight line (through
  buildings and the lake). A failed respawn now leaves them where they were.

Measured headless (new map, 24 cars): traffic update about 0.2 ms a frame. Over 70 s: no two cars stuck inside each
other, median gap 1.7 to 2.2 s, hard braking under 1% of samples (same as before).
- Also in this merge: dents no longer stutter. `reshade()` in `car-detail.js` writes the crease normals into the
  body's own normal buffer with shared scratch arrays (same normals as before, no new arrays or GPU buffer per
  dent), and `39-warmup.js` runs it once per car behind the loading screen ("dent shading" job). A scripted crash
  in check:start cost 30 to 50 ms before, about 20 ms after. `check:cops` now tries up to 6 officers.

LIVE: 2026-12-15 15:57Z on main a749625 (check:trafficlife in check:all, both maps).

## 20.3 police pursuits (WIP, HANDED OFF 2026-12-15 16:12Z)

Branch `s20-police`, last commit `cf61179` (on main 8dc61fa plus docs). Spec: docs/specs/stages-16-17-20-21-world-performance.md section 5.
Code: `src/game/police-life.js` (new) + hook lines marked "stage 20.3" in `12-police.js` (policeInput) and
`14-law-loop.js` (updateLaw). Check: `scripts/check-police-life.mjs` (run: `node scripts/check-police-life.mjs`
and `DD_NEWMAP=0 node ...`; not yet in package.json).

Built:
- Corner speed: `cornerSpeed()` reads the bends on the unit's route (every 0.25 s) and caps its speed, braking at
  about 8 m/s². Hard turns taken over 20 m/s: 63% before, 16% (new map) and 0% (old map) now.
- Search: `noteSeen()` records where you were last seen; once out of sight (`searching()`, lastSeen over 1 s ago)
  units drive to that spot plus your heading, then to random streets 25-70 m round it (`searchTarget()`), instead
  of homing in on where you really are. Before, a hidden player 230 m away got found; now units stay near the
  last sighting and you evade.
- Wall trouble: `noteStuck()`; 3 stuck-and-reverse events in 25 s sets `ai.giveUp`; updateLaw clears it once over
  70 m away and out of view, and the usual spawn replaces it.
- Gentler at 1-2 stars: `topSpeed()` 22/24 m/s at 1 star, 26/29 at 2, unchanged from 3 (27 route, 33 direct, 34 far).
- Angled stop: pulling up to a stopped or on-foot player, the unit aims 4 m to one side.
- Roadblocks at 4-5 stars: `roadblockSpot()` finds a road point 150-210 m ahead along the roads, out of line of
  sight; one cruiser parked across it (`ai.block`, braked), every 45 s at most, only within the usual unit limit
  (STAR_COPS + 1). It's cleared once you've passed within 40 m (or after 60 s) and it's out of view.

Test results on the branch: check:policelife passes on both maps, check:law and check:cops pass.
Open: `check:chase` (scripts/check-pursuit.mjs, not mine) failed once on the old map: "police took 54 s to reach
you at 0,0". Not looked at yet; suspect the corner slowdown or a 1-2 star speed cap in its scenario. Also still to
do: package.json `check:policelife` (both maps, like check:trafficlife), add to check:all, `"policelife": 40` in
scripts/check-times.json, the DIAG lines in the search test can stay (env DIAG only).

Next after 20.3: 20.4 emergency responses (spec section 6).

## 20.3 C-city resumption

Integrated cf61179 on c/city-pursuit with R45 shoreline guards. Stopped and deployed cars hold the handbrake. Roadblocks use roadY and reject wet ground and boats. Search records real sightings independently of the minimum wanted timer, and line of sight tests the player even while driving to a search point. Corner braking begins before the waypoint and distant calls over 450 m get prompt dispatch. Test results on the current city include 44.6 s at the far corner (was 54.4), 54 of 1493 hard-turn samples over 20 m/s (was 296 of 1025). Both maps pass check:policelife. Check latest CI and local results before deployment. Continue with 20.4 after release.
- 20.3 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-18 21:59Z 20.3 live 1f0e5cc. Police brake for bends, search around actual last sightings and park occasional roadblocks on dry roads at four or five stars. Shoreline guards remain active. Deploy and stable confirmed. Next 20.4.

## 20.4 C-city on c/city-services
Emergency vehicles follow the road until a clear short approach. They park with a handbrake and send one crew per role, with limited departing units. Crews use dry exits and surface heights. Dispatch releases its patient after an interrupted job, theft or distance cull. A failed response times out (55 s driving, 18 s working). No boats dispatched by this system. Reused existing navigation, lights, sirens and particle pool. npm run check:services passed both maps including the old blocked approach to the starting block, theft and shoreline recovery. Remaining gates are build, changed checks, CI and deploy. Continue 28.3 after release.
- 20.4 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-18 22:18Z 20.4 live 1b83245. Emergency vehicles follow roads until a clear short approach and use the handbrake during treatment. Dispatch limits incidents to one per role. Dry exits, shoreline recovery, elevated hoses and cancellation cleanup are covered by the response logic. GitHub Checks, Deploy, stable and two-minute seed 7 simulation confirmed. Stage 20 complete. Owner added one hydrant request before pausing. On resume, pull, check BOARD, read docs/handoff/stage-28.md and claim 28.3 multiplayer boats and combat, including R8 boat sounds if still free. No 28.3 changes started.

## R51 directional dispatch and five stars
C-city c/city-response. Existing HQ and precinct dispatch the first cruiser. Reinforcement patrols use dry road locations near two additional staging points (Sunset Heights and tank yard) or offscreen approaches around the call. Uses visibility, traffic, other peers, road connectivity and angle to existing units. No new buildings. One military tank can deploy at five stars, stays ashore and uses the tank cap and real turret. Online state army is optional. New check:dispatch passed across five spots, movement and single-shot test. Local two-client worker under 80 ms latency with jitter confirmed deployment and recall on both clients. Reconnect at /tmp/response. Verify /tmp/pulocklog, /tmp/puci, /tmp/pubuild and /tmp/puchanged before deployment. Follow COLLAB, stable and smoke checks. Next 29.4 per R27.
- R51 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-19 16:53Z R51 live 689e601. Dry road reinforcements use multiple approaches, including Sunset Heights and docks dispatch points. Five stars brings one armored unit with turret synchronization. No extra buildings. Deploy, stable and seed 7 simulation confirmed. Next 29.4.
