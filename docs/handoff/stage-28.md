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

## Status

- 28.1: built on `s28-water`, local checks passing; merge after stage 27's last part (`r6-polish`) is live.
