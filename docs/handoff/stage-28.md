# Stage 28: water, swimming, boating and the coast (city lane, A-city)

Spec: the owner's message of Dec 14 4:48 PM (25 sections; summary and phases in the roadmap, stage 28). Refs in the
project folder `refs/water/` (feel only; names and map stay original). Report to the owner after each phase.

## 28.1 Connected water world (branch `s28-water`)

What it adds, file by file:

- `src/game/world-plan.js`: `CHANNELS` (the WESTWATER CUT, 30 m wide, 4.6 m deep, from Mirror Lake's west end to the
  sea at x = -500), `BRIDGE` (clearances: 5.6 m for road bridges, 2.8 m for footbridges), `SEA_MARGIN` (150 m of open
  sea round the city's BOUNDS). Lakeshore Drive and Dry Creek Road carry `bridge: true`; the island footbridge too.
  The dirt track's north half was cut (it ran into the channel).
- `src/game/world-layout.js`: `makeGround` deepens Mirror Lake (shallow edges, about 4.6 m in the middle, a beach
  round the island), cuts the channel with sloping banks, and deepens the sea offshore. `channelAt()` is shared.
  `bridgeProfile()` lifts a road's height profile over the water to the clearance and ramps it back at 8%.
- `src/game/world-net.js`: bridged samples level no ground; a channel keeps its full depth past the abutments.
- `src/game/world-bridges.js`: the bridges themselves: decks (drivable floors, `decks.js`), parapets and rails with
  colliders, abutments, steel tied arches over the road bridges (no piers in the water), slim piers under the footbridge.
- `src/game/terrain.js`: `setOutside()`: past the ground grid the sea bed is deep (SEA_Y - 7.5), not 0.
- `src/game/01-city-layout.js`: `PLAY` (the outer boundary) is BOUNDS + SEA_MARGIN on the new map.
- `src/game/world-edge.js`: `coastPush` no longer stops anything at the coast; it is the outer ocean boundary now
  (a soft barrier for vehicles; people are clamped to PLAY anyway).
- `src/game/water.js` (new): the shared water system. `waterAt(x, z)` gives `{ y, bed, depth, kind }` or null; the
  sea, the lake and the channel share SEA_Y, pools are boxes added with `addPool()` (28.2 builds them). `splash()`,
  `bubbles()`. `vehicleWater(v, dt)`: deep water slows a car, brakes a fall into it, and floods the engine (`v.flooded`:
  no power until it has been out of the water 4 s). Helicopters and boats (`v.isBoat`, 28.2) are left alone.
- `src/game/swim.js` (new): swimming. `swimStep(dt)` (called from 35b before the jump/fall step), `poseSwim(ch, dt)`
  (crawl on the move, tread water standing still, turned about the hips), `poseSwimRemote()` (a friend in deep water
  is posed swimming from their position alone: no new network field), the oxygen bar (its own DOM element).
  Controls: WASD swim (camera-relative), SHIFT faster (stamina), C dives (CTRL is not used: CTRL+W closes the tab),
  SPACE up, SPACE at a quay/low wall climbs out (climb.js). Oxygen: 30 s, then 9 health a second.
- `src/game/water-look.js` (new): the drawn water. A grid (8 m) over PLAY with the depth at each point
  (attribute `wDepth`): turquoise and see-through in the shallows, deep blue offshore, foam at the shore; a ring plane
  carries the deep colour to the horizon. Ultra: moving waves (shader normals, bigger at sea) via `onBeforeCompile`;
  Classic: still surface, same colours. Under the surface a blue tint over the screen (a DOM overlay).
  The shader snippets were compiled with glslang offline (the cloud can't draw the game).
- Fixes found by the other lanes' checks: a road raised onto a bridge gets a wider, gentler bank (`world-net.js`,
  up to 26 m; a steep side threw cars: check:rampedge); a lot on the beach's slope (ground under 0) gets a stone base
  down to the sand and its colliders reach down there (`world-build.js` lots; a skydive landed under a floating
  marina shopfront: check:walls); nobody swims faster than 4 m/s (a pier's wall holds).
- Shared files, small diffs (HEADS-UP in the log 2026-12-15): `35b-step-people.js` (swim branch, pose call),
  `20-weapons.js` (no jump or fire while swimming), `33-input-handlers.js` (C sets `keys.dive`),
  `34-vehicle-physics.js` (`vehicleWater` hook, flooded engine), `31-online-sync.js` (friends swim pose),
  `mg-pvr.js` (Police vs Robbers start spot off the deepened lake), `18-combat-core.js` (a shot stops at the water's
  surface: kind "ground" with obj `WATER_HIT`, a splash and no bullet hole; it plays the ground impact sound until a
  water sound is added in `37-audio.js`, which is Claude B's file), `package.json` + `deploy.yml` (`check:water`).
- Checks: `npm run check:water` (new: lake and channel depths and width, bridges' clearance and decks, walking in and
  swimming, diving, oxygen running out, coming up, walking out, falling in off the bridge and from 40 m, a car
  driven into the lake, getting out of it, the outer boundary, the water mesh's size, the cost of a swimming frame).
  `check:edge` (new-map part): the coast is open from every side (you go on into the water), nobody passes PLAY.

Not in 28.1 (later phases): pools and lakeside picnic tables (moved here from stage 27), boats, docks and marinas,
ladders, swimming sounds and underwater ambience, rain ripples, map icons (28.2); boat seats and decks online (28.3);
Coast Guard (28.4).

## 28.2: boats and docks (branch `s28-boats`, on top of `s28-water`)

- `src/game/boat.js` (new): `BOAT_TYPES`: motor "Bayrunner", speed "Sea Viper", cruiser "Harbor Queen", patrol
  "Coast Patrol" (procedural lofted hulls, cabins, nav lights, the patrol boat's light bar and COAST PATROL markings;
  simplified from Blender models to keep the cost down). `buildBoat(kind, col)` makes a `newVehicle("boat")` with
  `isBoat`, `bt` (the type), a token door and `seatAt()` (the helm). `simBoat(v, dt, inp)`: arcade physics
  (throttle, drag, sideways grip, SPACE slides, rudder that bites with speed, planing bow lift, swell, rocking),
  hull sample points kept off land (terrain above WATER_Y - 0.12) and out from under docks (any deck lower than
  WATER_Y + 4.5; bridges are higher), pushed out of colliders, damage on hard hits, wake spray, the sea's edge (PLAY).
  `initBoats()` puts one at each `BOAT_SPOTS` entry; `boatHome(v)` (from `resetCar`) repairs it and sends it back;
  a boat nobody drives that is far from home drifts back to it.
- Getting in and out: `boatEnter` (from 05's `startEnter`: from a dock or from the water, swimming stops),
  `boatExitLocal` (the nearest deck beside the hull within reach, else the water), `boatExitDone` (standing on the
  deck, or swimming with a splash). `nearestVehicle` reaches a boat from a dock up to 3.4 m above it.
- `src/game/boat-docks.js` (new): `DOCKS` (the lake marina jetty, Westwater Landing on the west coast, the Coast
  Patrol station on the east docks), `BOAT_SPOTS`, `LADDERS`. Built in `world-places.js` (`jetty`, `coastpatrol`,
  `buildDocks`); the beach pier gets ladders and a motorboat, the east marina a cruiser and a speedboat across its
  finger tips and a ladder. 8 boats, 12 ladders.
- `swim.js`: SPACE beside a ladder climbs it (`nearLadder`, then `startClimb`).
- Shared files, small diffs (HEADS-UP in the log): `35a-step-drive.js` (`simBoat` dispatch), `04-vehicles.js`
  (`initBoats`), `06-skids-input.js` (`resetCar` sends a boat home), `05-player.js` (boat entry and exit),
  `seat-fit.js` (`doorSeat` asks `v.seatAt`), `31-online-sync.js` (a friend's boat is built as a boat; its seats
  and passengers are 28.3), `world-build.js`, `city-kit.js` (sign names), `package.json` + `deploy.yml`.
- Check: `npm run check:boats`: 8 boats at the docks afloat, boarding from every dock, each type's speed, turning,
  reverse and bow lift, rams into a beach, a quay wall, a lake shore and a jetty (never on land, never under a deck),
  the lake → Westwater Cut (under the bridges) → open sea → Westwater Landing run for the motorboat and the cruiser,
  getting out onto a deck and into open water, swimming to a boat and climbing aboard, all 12 ladders, the cost.
- Not in 28.2: engine and water sounds (`37-audio.js` is Claude B's: asked in REQUESTS.md), pools and picnic tables,
  map icons for the docks (later), passengers and shooting from boats (28.3).

## Status

- 28.1: on `s28-water`, Checks green; in line for the merge lock.
- 28.2: on `s28-boats` (on top of 28.1), check:boats passing; merges after 28.1 is live.

## R41–43 recovery on c/city-island

Main f269455 deployed R34–40, seed 7 smoke clean. Owner then reported floating Mirror Island crossing, local traffic pileups and moving shadow flicker. B34–36 take priority. Bridge formerly stopped over submerged terrain. Registered a full bank-to-bank deck from x -82 to -138, approached at 11.5% with boards at collision height. Small motorboat dock west of the island. Shifted sign posts away from turning area and extended the dock head into deep water after first tests. New check:water drove and walked both ways. check:boats covers boarding and all ladders.
Traffic uses local spawn spacing, exit queue counts, conflicting approach priority and an oncoming check before passing. Shadow depth now refreshed every main scene frame, including interpolated cars, with only reflection captures alternating on slow frames. Run check:changed, build, check:trafficlife both maps and branch CI before merging. R33 still parked at 42fb113 pending these fixes.
- Legacy grid crash test found a 15 m no-pass zone could permanently block the short edge. Restrict the last 4 m and busy approaches, still check for opposing traffic. Legacy traffic check passed. New dock and ladder tests passed. B21 original 45 ms entry gate intermittent with concurrent suites, shadow freshness 40/40.
- R41–43 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

R44 added to same branch after the owner reported the Sea Viper's wet floor. The cockpit floor is just 5 cm above water and pitches below the water plane. A hull-shaped top-facing depth-only mesh now runs between opaque and transparent water draws, attached to the rocking boat. The stern keeps freeboard on turns. Tapered motor covers and an over-the-rail boarding and exit arc replace the rectangular cowl and car-door dip. check:boats covers all four hull kinds. Run the vehicle checks in ARCHITECTURE before pushing. Existing backup 3da6fce still covers this build (main only changed claims).

## R45–47 checkpoint
R45 in verification. Police now brake before banks, reject wet doors and underwater engagement, and ignore delayed network attacks on swimmers. See scripts/check-police.mjs Mirror Lake fixture. Check /tmp/newcops, /tmp/ivres, /tmp/ichanged and latest branch Actions. R46 GPS icons plus search and R47 measured gait are next. See docs/handoff/priority.md. Keep C-city lock through verification and deploy.

## 14:51Z resumed with R46 and R47
Local vehicle checks all passed including isolated Node 22 entry (/tmp/ientry2). R45 Mirror Lake checks passed. R46 icons and zoom labels use the GPS catalog with search, filter, and click to route. check:map passed 360 routes, 43 to 67 symbols at test zoom levels. R47 actual displacement drives local sideways, reverse and forward IK, layered torso animation and filtered pace. check:npccrowd passed. New map pedlife passed at 0.325 ms. Check old map wall test (/tmp/walllog) and /tmp/resumec. Build passed. Final branch CI and release outstanding. Check /tmp/rchanged plus GitHub. Release only on green, follow COLLAB.md.

14:53 UTC. Waypoint, copnet and boat suites passed. Grid map wall test caught the subject standing socially (lstand) for its 12 s window. End incidental chats in this fixture only and keep the original deadline. Check /tmp/gridwall after retest. Full changed checks running /tmp/rchanged.

15:03Z. Grid wall retest passed at 3.7s. GitHub check:interiors on e0e3215 required the shared style name directly in 32-maps. Restored it. Local check:interiors and build passed. Local concurrent check:changed Bayrunner 49ms, isolated check:entry 23.6 ms Bayrunner, all passed. Watch B21. See /tmp/isci2 for latest checks. After stable, /tmp/idone.py prepares release notes and R33 claim from main.

2026-12-18 15:16Z R41–47 live 15af077. Mirror Lake bridge ramps, island launch, traffic queues, moving shadows, dry boat interiors, shoreline pursuits, searchable GPS symbols and directional NPC strides. See docs/handoff/stage-28.md. Deploy and stable confirmed. Next R33.

## 28.3 multiplayer boats and R8 audio
2026-12-19 03:42Z C-city. Press F beside a friend's piloted boat from the dock or water. Space toggles walking on deck and returning to the seat, F leaves. The pilot uses the existing one-handed drive-by rules. Standing crew use foot combat. Deck offsets extend rd, hull pitch/roll and berth are optional on v. The motor and patrol have two passenger seats, cruiser three, speedboat one. Local check:boats, check:audio, check:boatcrew and two real game clients via the local room worker with simulated 80 ms lag + 60 ms jitter passed. No browser or listening test. Recovery from /tmp/boatcrew, see /tmp/btlocklog, /tmp/btci, /tmp/btbuild, /tmp/btchanged and /tmp/btdep. Follow COLLAB before shipping, confirm stable and smoke test. Next 28.4 Coast Guard then R51 police response.
- 28.3 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-19 04:24Z 28.3 and R8 live f6dfd72. Board a friend’s boat with F, stand and sit with Space. Crew position in hull coordinates extends rd. Optional pitch, heel and berth on v. Marine sound uses bounded Web Audio voices. Deploy, stable and seed 7 simulation confirmed. Next 28.4.

## 28.4 Coast Guard and wrecks
2026-12-19 04:29Z C-city. Dispatch one launch at sea or two at four and five stars. Active marine pursuit suspends new land unit dispatch. The clear-water route, hull depth, clearance, hidden diver check, brief recall and 5 Hz steering are in coast-guard.js. Optional cg in police snapshots keeps launches separate from road units. A pilot fires on boat hulls at three stars and up. A wreck floods for eight seconds after the normal burning interval. check:coastguard measured 0.0004 ms off duty and 0.053 ms per tick for two launches (headless component time). Closest approaches 12 m to a boat and 17 m to a swimmer. Local two-client worker showed the patrol afloat. Follow COLLAB for release, /tmp/coast, /tmp/cglocklog, /tmp/cgci, /tmp/cgbuild, /tmp/cgchanged and /tmp/cgdep. R51 next.
- 28.4 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-19 05:05Z 28.4 live b81cbec. Coast Guard launches use the existing wanted system and boat physics, with optional cg police snapshots. Wrecks flood and settle on the bed. Deploy, stable and seed 7 simulation confirmed. Next R51.

Perf follow-up for stage 16. Both boat releases passed GitHub and all local checks including retests. Batch entry and chain tests had intermittent timing spikes. On 28.4 entry passed isolated (31.5 ms max of the three flagged boats), chain reached 52.1 ms on first isolated run then 24.7, 30.2 and 28.1 ms. Profile these spikes, keep current thresholds.

## R58 water feedback
c/city-waterfx. One capped dynamic batch for impact crowns, droplets, spreading rings, and speed-dependent curved wakes with bow spray. Water material animates in Classic and Ultra. Local and remote boats including patrols share the same sampler without extra messages. Retain Three r128 updateRange.count. npm run check:waterfx, check:boats and check:water passed. Two headless WebSocket clients at 80–140 ms lag each way observed an active wake during a moving deck ride and jump. No browser visual verification. After Deploy verify stable and smoke test, release lock, return to 21.4 then performance.
- R58 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-19 22:11Z R58 live aacbb1a. Surface motion in Classic and Ultra, impact crowns, swimmer rings and curved wakes from local and online boats in one bounded batch. Deploy, stable and seed 7 simulation confirmed. Next 21.4.
Local check:entry 50 ms in batch and 35.6 ms isolated (passed). Keep performance follow-up. GitHub Checks all green.
