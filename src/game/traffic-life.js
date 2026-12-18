// Stage 20.2 traffic AI: small additions on top of the lane driving in 07-traffic.js (no new pathfinding, same cars).
//  - following: keep about a 1.2 s gap to whatever drives ahead in your lane, matching its speed instead of
//    braking late and hard (follow)
//  - speed changes ease in and out (smoothSpeed): no instant jumps from cruising to braking, but a real emergency
//    still gets full brakes at once
//  - crashes: a crashed or knocked-loose car on or by the road ahead makes drivers slow right down to pass (slowForCrash)
//  - junctions: a driver doesn't pull into a junction when the road it turns onto has a stopped car right at its start
//    (junctionFull), so it doesn't end up standing in the middle blocking everyone; after a while it goes anyway
//  - back on the road: a car knocked loose that ends up at rest, still driveable and close to a lane facing roughly
//    the lane's way, drives on again (tryRejoin)
//  - stuck for good: a car that has waited a long time, far from every player and out of sight, is put somewhere
//    else (stuckForGood); 07-traffic.js already does the same for crashed cars
import { NET, arriveDir, lanePoint, nearestRoad } from "./road-net.js";

export const TLIFE = { stats: { rejoin: 0, recycle: 0, holdJunction: 0, crashSlow: 0 } };
const _lp = { x: 0, z: 0, h: 0 };
const GAP_T = 1.2;   // seconds of gap at speed

// desired speed to sit behind a leader `ahead` m in front (bumper gap `gap`), the leader moving at vLead along our way
export function follow(speed, ahead, gap, vLead) {
  const v = Math.max(0, vLead);
  const want = gap + GAP_T * Math.max(speed, v * 0.8);
  const comfort = Math.max(v + 0.55 * (ahead - want), speed - 3.5);   // closing the time gap: gently, never a stamp on the brakes
  return Math.max(0, Math.min(comfort, (ahead - gap) * 1.4));   // the old bumper rule stays the hard limit
}

// speed changes: braking as firm as it needs to be straight away (the time gap in follow() makes it gentle in the
// first place), pulling away eases in instead of jumping to full acceleration. Returns the new speed
export function smoothSpeed(t, desired, dt) {
  const v = t.speed;
  if (desired < v) {
    const hard = desired < v - 4;
    t.acc = 0;
    return Math.max(desired, v - (hard ? 9 : 5) * dt);
  }
  const want = Math.min(2.6, (desired - v) * 1.6);
  t.acc = Math.min(want, Math.max(0, t.acc || 0) + 3.5 * dt);   // about 0.75 s to full pull
  return Math.min(desired, v + t.acc * dt);
}

// a crashed car (knocked loose, or a wreck) up to 40 m ahead and near our lane: ease down to pass it
export function slowForCrash(t, traffic, fx, fz, desired) {
  for (const o of traffic) {
    if (o === t || o.mode !== "free") continue;
    const dx = o.pos.x - t.pos.x, dz = o.pos.z - t.pos.z;
    if (Math.abs(dx) > 42 || Math.abs(dz) > 42) continue;
    const ahead = dx * fx + dz * fz;
    if (ahead < 2 || ahead > 40 || Math.abs(dx * fz - dz * fx) > 7) continue;
    const lim = 5 + Math.max(0, ahead - 12) * 0.35;
    if (lim < desired) { desired = lim; t.crashSlow = true; }
  }
  return desired;
}

// the road we turn onto at the junction ahead has a stopped car close to its start: hold before the junction
export function junctionFull(t, traffic) {
  if (t.seg !== 0 || t.ne === undefined) return false;
  for (const o of traffic) {
    if (o === t || o.mode === "off" || o.speed > 1.5) continue;
    if (o.mode === "ai") {
      if (o.seg !== 0 || o.e !== t.ne || o.dir !== t.ndir) continue;
      if (o.s - o.type.half < t.type.half * 2 + 3) return true;
    } else {   // a crashed car sitting on the start of that road
      lanePoint(NET.edges[t.ne], t.ndir, 4 + t.type.half, 2.6, _lp);
      if (Math.hypot(o.pos.x - _lp.x, o.pos.z - _lp.z) < 3.2 + o.type.half) return true;
    }
  }
  return false;
}

// Count stopped traffic near the exit of this junction, not the entire
// street. Through traffic on the other side must not divert our driver.
export function queued(traffic, edge, dir) {
  let count = 0;
  for (const o of traffic)
    if (o.mode === "ai" && o.seg === 0 && o.e === edge && o.dir === dir && o.s < 28 && o.speed < 2) count++;
  return count;
}

// Check the oncoming lane before swinging out past a stranded vehicle.
export function clearToPass(t, traffic, fx, fz) {
  if (t.len - t.s < 4 || t.busyT > 0) return false;
  for (const o of traffic) {
    if (o === t || o.mode !== "ai") continue;
    const dx = o.pos.x - t.pos.x, dz = o.pos.z - t.pos.z;
    const ahead = dx * fx + dz * fz;
    if (ahead < -4 || ahead > 16 + 4 * o.speed) continue;
    const side = dx * fz - dz * fx;
    if (side > 1 && side < 6.5) return false;
  }
  return true;
}

// someone else is crossing the junction ahead on a path that cuts ours: wait at the line. Cars from our own road
// follow each other in, and two cars going straight on from opposite sides pass each other
export function junctionBusy(t, traffic) {
  if (t.seg !== 0) return false;
  const [ax, az] = arriveDir(NET.edges[t.e], t.dir);
  for (const o of traffic) {
    if (o === t || o.mode !== "ai" || o.node !== t.node || o.e === t.e) continue;
    // Reserve a conflicting turn before both cars cross the stop line.
    // Nearest moving approach wins. A tie breaks by stable traffic slot.
    if (o.seg === 0) {
      const rem = o.len - o.s, ours = t.len - t.s;
      if (o.speed < 2 || rem > 10 || rem > ours || (rem === ours && o.idx > t.idx)) continue;
    }
    if (o.turn === 0 && t.turn === 0) {
      const [bx, bz] = arriveDir(NET.edges[o.e], o.dir);
      if (ax * bx + az * bz < -0.8) continue;
    }
    if (o.seg === 1 && o.s > o.len - 2) continue;   // just leaving
    return true;
  }
  return false;
}

// a knocked-loose car that has come to rest: back into its lane if it's driveable and close enough. Returns the
// { e, dir, s, off } to start from, or null. canSee: whether a player would see it jump (then only small fixes)
export function tryRejoin(t, canSee) {
  if (t.wreck || t.burnT > 0 || t.driverDead || t.riderGone || (t.dmg || 0) >= 95 || t.type.bike) return null;
  const q = nearestRoad(t.pos.x, t.pos.z, 7, (id) => NET.edges[id].noTraffic || NET.edges[id].cls === "walk");
  if (!q) return null;
  const E = NET.edges[q.e];
  const hx = Math.sin(t.heading), hz = Math.cos(t.heading);
  let best = null;
  for (const dir of [1, -1]) {
    if (E.oneway && dir !== E.oneway) continue;
    const sd = dir > 0 ? q.s : E.len - q.s;
    lanePoint(E, dir, sd, 2.6, _lp);
    const dot = hx * Math.sin(_lp.h) + hz * Math.cos(_lp.h);
    const off = (t.pos.x - _lp.x) * Math.cos(_lp.h) - (t.pos.z - _lp.z) * Math.sin(_lp.h);
    const side = Math.hypot(t.pos.x - _lp.x - Math.cos(_lp.h) * off, t.pos.z - _lp.z + Math.sin(_lp.h) * off);
    if (!best || dot > best.dot) best = { e: E.id, dir, sd, dot, off, side, h: _lp.h };
  }
  if (!best) return null;
  const maxTurn = canSee ? 0.94 : 0.64;   // in sight: within about 20 degrees of the lane; out of sight: about 50
  if (best.dot < maxTurn || Math.abs(best.off) > (canSee ? 2.2 : 4.5) || best.side > 1.5) return null;
  return best;
}

// an AI car waiting too long, far from everyone and out of sight: move it somewhere else
export function stuckForGood(t, far, seen) {
  return t.mode === "ai" && t.stuckT > 30 && far > 60 && !seen;
}
