// Stage 20.3: police pursuits. Small helpers used by 12-police.js (policeInput) and 14-law-loop.js (updateLaw).
//  - corner speed: a unit following its route slows for the bends ahead instead of arriving flat out
//  - search: once you're out of sight they drive to where you were last seen and then search the streets round it,
//    instead of homing in on where you really are
//  - wall trouble: a unit that keeps getting stuck (3 times in 25 s) gives up and is cleared once no one sees it;
//    a fresh one comes from the station in its place (same number of police)
//  - gentler at 1 and 2 stars (lower top speeds), unchanged at 3 to 5
//  - roadblock: now and then at 4 and 5 stars, one cruiser parked across the road a block or two ahead of you,
//    placed where you can't see it appear; it counts toward the usual number of units
import { nearestRoad, pointAt, routeBetween, NET } from "./road-net.js";
import { hasLOS, law } from "./11-wanted.js";

export const PLIFE = {
  stats: { search: 0, giveUp: 0, roadblock: 0, cornerSlow: 0 },
  last: { x: 0, z: 0, vx: 0, vz: 0, t: -99 },   // where you were last seen (or reported)
  blockT: 25,
};

// top speeds by stars: [route, direct chase]. 3+ stars keep the old numbers
const TOP = [[12, 12], [22, 24], [26, 29], [27, 33], [27, 33], [27, 33]];
export function topSpeed(stars, direct, far) {
  const t = TOP[Math.max(0, Math.min(5, stars))];
  if (direct) return t[1];
  return stars >= 3 && far ? 34 : t[0];   // flat out across town only from 3 stars
}

// the slowest speed the bends on the route ahead allow from here (m/s); Infinity on a straight run.
// P: route points [[x, z], ...], k: the segment the car is on. Braking at about 8 m/s² into each bend.
export function cornerSpeed(P, k, x, z) {
  if (!P || P.length < 3) return Infinity;
  const ax = P[k + 1][0] - P[k][0], az = P[k + 1][1] - P[k][1];
  const h0 = Math.atan2(ax, az);
  let d = Math.hypot(P[k + 1][0] - x, P[k + 1][1] - z), best = Infinity;
  for (let j = k + 1; j + 1 < P.length && d < 70; j++) {
    const bx = P[j + 1][0] - P[j][0], bz = P[j + 1][1] - P[j][1];
    let th = Math.atan2(bx, bz) - h0;
    while (th > Math.PI) th -= Math.PI * 2;
    while (th < -Math.PI) th += Math.PI * 2;
    th = Math.abs(th);
    if (th > 0.25) {
      const vc = Math.max(9, 30 - 13 * th);              // 90 degrees: about 10 m/s, 45: about 20
      best = Math.min(best, Math.sqrt(vc * vc + 2 * 8 * Math.max(0, d - 5)));
    }
    d += Math.hypot(bx, bz);
  }
  return best;
}

// remember where the local player was last seen (called every frame from updateLaw)
export function noteSeen(simNow, pos, vel) {
  const L = PLIFE.last;
  if (law.seen) { L.x = pos.x; L.z = pos.z; L.vx = vel.x; L.vz = vel.z; L.t = simNow; }
}
// out of sight long enough that the units stop knowing where you are
export function searching(simNow) {
  return law.stars > 0 && law.contact && PLIFE.last.t >= law.wantedT && simNow - PLIFE.last.t > 1.0;
}
// where this unit should drive while it searches (a point on a road near where you were last seen)
export function searchTarget(ai, simNow, vx, vz) {
  const L = PLIFE.last;
  if (ai.sAt !== L.t) {                       // a new sighting: first go to where you were heading
    ai.sAt = L.t; ai.sN = 0;
    const lead = Math.min(3, 30 / Math.max(1, Math.hypot(L.vx, L.vz)));
    ai.sx = L.x + L.vx * lead; ai.sz = L.z + L.vz * lead; ai.sT = simNow;
    PLIFE.stats.search++;
  }
  // reached it, or it's taking too long: pick another street near the last sighting
  if (Math.hypot(ai.sx - vx, ai.sz - vz) < 14 || simNow - ai.sT > 14) {
    ai.sN++;
    for (let k = 0; k < 6; k++) {
      const a = ai.phase * 2.3 + ai.sN * 2.1 + k * 1.1, r = 25 + ((ai.sN * 17 + k * 11) % 45);
      const q = nearestRoad(L.x + Math.sin(a) * r, L.z + Math.cos(a) * r, 25);
      if (q && Math.hypot(q.x - vx, q.z - vz) > 18) { ai.sx = q.x; ai.sz = q.z; break; }
    }
    ai.sT = simNow;
  }
  return { x: ai.sx, z: ai.sz };
}

// a unit that keeps nosing into walls: true once it has been stuck 3 times in 25 s
export function noteStuck(ai, simNow) {
  ai.bumps = (ai.bumps || []).filter((t) => simNow - t < 25);
  ai.bumps.push(simNow);
  if (ai.bumps.length >= 3 && !ai.giveUp) { ai.giveUp = true; PLIFE.stats.giveUp++; }
  return ai.giveUp;
}

// roadblock spot: a road point about 150 to 200 m ahead of a fast car along the roads, out of your sight.
// Returns { x, z, h } (h: heading across the road) or null.
export function roadblockSpot(pos, vel, eye) {
  const sp = Math.hypot(vel.x, vel.z);
  if (sp < 12 || !NET.built) return null;
  const fx = vel.x / sp, fz = vel.z / sp;
  const end = nearestRoad(pos.x + fx * 260, pos.z + fz * 260, 90);
  if (!end) return null;
  const r = routeBetween(pos.x, pos.z, end.x, end.z, fx, fz);
  if (!r || r.pts.length < 2) return null;
  const P = r.pts;
  let d = 0;
  for (let k = 0; k + 1 < P.length; k++) {
    const sx = P[k + 1][0] - P[k][0], sz = P[k + 1][1] - P[k][1], L = Math.hypot(sx, sz);
    if (d + L >= 150 && L > 1e-3) {
      const f = Math.max(0, Math.min(1, (150 - d) / L));
      for (let g = f; g <= 1 && d + g * L <= 210; g += 6 / L) {
        const x = P[k][0] + sx * g, z = P[k][1] + sz * g;
        const q = nearestRoad(x, z, 6);
        if (!q) continue;
        const e = NET.edges[q.e], pa = pointAt(e, q.s);
        if (e.cls === "walk" || e.noTraffic) continue;
        if (hasLOS(eye, { x: q.x, z: q.z })) continue;   // you'd see it appear
        return { x: q.x, z: q.z, h: Math.atan2(pa.tx, pa.tz) + Math.PI / 2 };
      }
    }
    d += L;
    if (d > 210) break;
  }
  return null;
}
