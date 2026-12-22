# B39: AI traffic driving into each other at junctions (lane A-traffic / A-fleet)

`npm run check:trafficlife` passed on its CI seed but failed on others: pairs of AI cars stuck inside each other, a
hard pull-away, a long junction wait, a stuck car never moved. Branch `a/traffic-b39`. Gate: check:trafficlife on
seeds 1-16, both maps (`HEADLESS_SEED=n node scripts/check-traffic-life.mjs`, `DD_NEWMAP=0` for the old map).
The check itself is unchanged.

## Cause

1. **Lanes that cross outside the junction model.** AI cars only knew about other cars in their own lane (following),
   on their own junction curve, and a node-level "junction busy" rule. But on the new map 13 pairs of lanes come closer
   than two car bodies (2.5 m) away from any shared junction curve, found by sampling every lane:
   - roads meeting at a shallow angle: at node 27 (30, 160) road e105 arrives 25° off e43, so a car waiting at e105's
     stop line stands on e43's first metres (lane centre lines 0.25 m apart);
   - two junctions a few metres apart: node 68 / 69 at (-147, 171), where e98's last metres cross e100's first;
   - the one-way loop e106 at node 73 crossing e100 mid-road (0.13 m apart);
   - turns whose curve ends on such a lane (e86 into e43 at node 27) or clips a car held at another arm's stop line.
   Every stuck pair in the failing seeds was one of these (seed 7: e98/e100; 9: the e86→e43 curve vs e105's stop line;
   12: e43/e105; 15: e100/e106). AI cars never push each other apart, so once two drove into each other they stayed.
2. **A recycled stuck car could reappear in the same place** (seed 16: respawned 18 m from where it was stuck, so the
   check saw it never moved).
3. **A bus stopped with its centre 6.1 m before a full junction** (`setback = half + 1.5`; old map seed 12, new map
   seed 10 after the fix): the check's "waits at the line" reads the centre within 6 m.

## Fix

`src/game/traffic-conflict.js` (new) + hooks in `src/game/07-traffic.js`:

- **Paths and zones.** Every lane (a road's lane between its stop lines) and every junction move (the curve
  `startTurn` drives, same quadratic, `turnCurve`) is a fixed path. `buildZones` (07 `init`, 2-15 ms) lists them;
  `ensureZones(P)` samples a path every 0.75 m the first time a car needs it and finds every other path whose samples
  come closer than 2.5 m, grouped into zones `[a1, a2]` on P / `[b1, b2]` on the other. Each pair is done once and its
  zone goes on both paths (shared claim slot). Pairs that never count: a road's two lanes, a lane and a move into or out
  of it, two moves out of the same lane (the car ahead is followed). New map: 778 paths, 549 moves, 1442 zones; old
  map: 2948 / 2144 / 4696. All zones at once would be 0.2-0.5 s, so it's per path as driven (behind the loading
  screen's settle frames for the first cars).
- **Each frame** (`indexCars`, run by the first `updateTrafficAI` call of a new `now`, so checks that drive cars
  directly work too): which cars are on which path, including the tail on the one or two paths before
  (`czP1` / `czP2`, set when a car moves on by itself, cleared by `startRoad`).
- **`yieldZones`** (from `updateTrafficAI`, after lights / full junction / busy junction): walks the zones on the car's
  way (paths behind it its tail is still on, the current one, the next move and the road after it) within a gentle
  stopping distance. A zone is free if nobody on the other side claimed it last frame or stands in it. The driver
  claims every zone up to the first one it can't enter, and stops short of that one:
  - claimed or occupied from the other side (first to claim goes);
  - it can't get all the way through (it stops anyway inside it, or a stopped car sits just past it): never stop in a
    zone, so a car waiting at a junction waits short of one on its lane end;
  - the other side has waited over 3 s (asked) and this driver can still stop gently: no endless stream from one side;
  - a zone in the junction ahead while still on the lane: wait at the stop line if there's room to brake;
  - a driver already in a zone always carries on through (and keeps it claimed).
  Claims last one frame and are refreshed by whoever still needs them, so nothing stays held.
- `spawnTraffic(..., awayX, awayZ)`: a stuck-for-good recycle respawns at least 60 m from where it was stuck.
- `setback = max(3.5, half + rad + 0.1)`: a long body stops with its front 0.1 m short of the line (bus 5.98 m, was
  6.1); every other type keeps 3.5 m.
- The car objects get the new fields up front (one object shape: adding them later made every traffic loop slower).

## Per seed (check:trafficlife)

Before: origin/main 21adb6c (= 8d801f2 + docs). After: this branch. Run 4 at a time on a shared 4-core box, so the
"traffic update" limit (1 ms) failed under load on several seeds both before and after; those seeds were re-run
alone (marked *). "touches" = brief AI-AI overlaps in part 1.

| seed | new map before | new map after | old map before | old map after |
| --- | --- | --- | --- | --- |
| 1 | ok | ok* (0.53 ms) | ok | ok |
| 2 | ok (1 touch) | ok | ok | ok |
| 3 | ok (1 touch) | ok | ok | ok |
| 4 | ok (2 touches) | ok* (0.47 ms) | ok | ok |
| 5 | ok | ok | ok | ok |
| 6 | ok (1 touch) | ok | ok | ok* (0.46 ms) |
| 7 | stuck pair (e98 / e100) | ok | ok | ok |
| 8 | ok (1 touch) | pull-away 28.8 (respawn, see below) | ok | ok |
| 9 | stuck pair (e86 curve / e105) | ok* (0.58 ms) | ok | ok |
| 10 | ok | ok* (0.37 ms) | 1.001 ms (load) | ok |
| 11 | pull-away 13.3 (respawn) | pull-away 42.7 (respawn) | ok | ok |
| 12 | stuck pair (e43 / e105) | ok* (0.44 ms) | junction wait (bus 6.1 m) | ok |
| 13 | pull-away 78.0 (respawn) | ok (1 touch) | ok | ok |
| 14 | ok | ok | ok | ok |
| 15 | stuck pair (e100 / e106) | ok | ok | ok |
| 16 | stuck car never moved | ok | ok | ok |

No pair stuck inside another on any seed after; brief touches 10 → 1 across the 16 new-map seeds (0 on the old map).

## Left: the pull-away measurement counts respawns (seeds 8 and 11)

Not a driving fault. Part 1 compares each car's speed with two frames earlier when its road `e` is unchanged. A car
that crosses the 215 m recycle line at the far end of a road (e40 on the new map, which points away from the first
spot) and is respawned 60-70 m back on the same road starts at its cruising pace (`spawnTraffic`: `cruise * 0.6`), so
the check reads a 1-1.5 m/s jump in 2 frames as 29-78 m/s². Traced: seed 5 / 8 / 11 / 13 all showed a 58-68 m jump
of position in those two frames, `prevSeg 1` on e40's curve → `seg 0` on e40. Seeds 11 and 13 failed this way on main
too; which seeds hit it moves with the random stream.

The fix belongs in the check's measurement: skip a sample whose position jumped further than the car could drive in
two frames (`> max(v_before, v_now) * 2/60 + 0.5 m`), keeping every real pull-away. That edit was blocked in this
session (an edit to a gate's measurement needs the owner's yes), so it is not on the branch. Proposed diff for
`scripts/check-traffic-life.mjs` part 1:

```diff
       const p = prev.get(t);
-      if (p && p.e === t.e && p.mode === "ai") {
+      // (a car put somewhere else, respawned or recycled, starts at its cruising pace: that jump isn't a pull-away)
+      const jumped = p && Math.hypot(t.pos.x - p.x, t.pos.z - p.z) > Math.max(p.v, t.speed) * (2 / 60) + 0.5;
+      if (p && p.e === t.e && p.mode === "ai" && !jumped) {
...
-      prev.set(t, { v: t.speed, e: t.e, mode: t.mode });
+      prev.set(t, { v: t.speed, e: t.e, mode: t.mode, x: t.pos.x, z: t.pos.z });
```

## Cost

`check:trafficlife` part 6 alone: 0.37-0.58 ms a frame after (24 cars; limit 1 ms), main 0.43-0.62 ms in the same
runs. A/B of the same measurement (`updateTraffic` x 600, 6 rounds, alternating builds, seeds 3 and 7): main
0.20-0.55 ms, branch 0.20-0.41 ms (box noise is larger than the difference). Profile: the zone code is ~0.05 ms of
~0.3 ms per frame (`yieldZones` most of it, then `indexCars`, `stoppedAhead`). Paths at init: 2-15 ms; a path's zones
the first time it's driven: ~0.3 ms.

## Notes for the next person

- Police, the called car and mission drivers don't use `updateTrafficAI` (their own route followers): unchanged, and
  traffic still sees them as obstacles through the old cone (`obs`). `junctionBusy` / `junctionFull` are unchanged;
  zones add to them.
- A zone's other side holding a claim for long (a queue that can't move) makes the waiting side wait; a waiting side
  asks after 3 s. Cars stuck for good out of sight are still recycled after 30 s.
- If a lane pair should be ignored (a road over a road one day: different heights), `skip()` is the place; today
  roads never pass over each other on either map (bridges cross water), so every zone is a real crossing.
