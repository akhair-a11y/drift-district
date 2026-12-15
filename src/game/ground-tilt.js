// Cars and bikes tilt with the ground under their wheels (fix Dec 14, 2026: "when you go up the ramp, it's not
// tilting like an actual car"). The ground height is sampled under the front and rear axles and the left and right
// wheels; the whole vehicle (body and wheels) pitches and rolls to match, eased so a ramp's start and top round off.
// The vehicle's position, collisions and physics don't change: v.pos.y already follows the ground at its centre.
// In the air it keeps the angle it left the ramp with and slowly levels out. Online, friends' cars use the same
// function on their own copy of the city, so no extra data is sent.
import { groundHeightAt } from "./02-city-build.js";
import { terrainAt } from "./terrain.js";

export const TILT_MAX = 0.6;          // about 34 degrees: steeper than any ramp
const STEEP = 0.75;                    // a sample this much steeper than the ramp (off a ledge, a wall) is ignored
function axles(v) {
  if (v._axles) return v._axles;
  let a = 0, w = 0, n = 0;
  for (const wh of v.wheels || []) { a += Math.abs(wh.g.position.z); w += Math.abs(wh.g.position.x); n++; }
  // a tank stands on its first and last road wheels (tank.js TRACK.wheels: +-2.35, tracks at +-1.38), not the average
  if (v.isTank) return (v._axles = { a: 2.33, w: 1.38 });
  return (v._axles = { a: n ? Math.max(0.5, a / n) : (v.halfL || 2) * 0.62, w: n ? Math.max(0.3, w / n) : (v.halfW || 0.9) * 0.8 });
}
// the pitch (nose up is negative, three.js X) and roll (left side up is positive, Z) of the ground under v
export function groundSlope(v, out) {
  const { a, w } = axles(v);
  const h = v.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
  const y = v.pos.y, x0 = v.pos.x, z0 = v.pos.z;
  // a sample past a ledge (the top of a ramp, a kerb drop) carries the slope on from the other side, like the wheel
  // still on the ground would; with nothing usable on either side the vehicle stays level that way
  // (on the hills' own ground, though, a steep sample is the hill getting steeper, not a ledge: it counts, Dec 15)
  const hill = onHill(x0, z0, y);
  const g = (dx, dz, r) => { const s = groundHeightAt(x0 + dx, z0 + dz, y + 0.3); return Math.abs(s - y) > r * STEEP && !(hill && isHill(x0 + dx, z0 + dz, s)) ? null : s; };
  const pair = (p, q) => (p == null && q == null ? [y, y] : p == null ? [2 * y - q, q] : q == null ? [p, 2 * y - p] : [p, q]);
  const [hf, hb] = pair(g(fx * a, fz * a, a), g(-fx * a, -fz * a, a));
  const [hl, hr] = pair(g(lx * w, lz * w, w), g(-lx * w, -lz * w, w));
  out.p = Math.max(-TILT_MAX, Math.min(TILT_MAX, -Math.atan(restSlope(hb, y, hf, a, hill))));
  out.r = Math.max(-TILT_MAX, Math.min(TILT_MAX, Math.atan(restSlope(hr, y, hl, w, hill))));
  return out;
}
// the slope a rigid body rests at over ground heights lo (at -d), mid (at 0) and hi (at +d): the chord from end to
// end, or, over a crest (the middle above that chord, like the edge of a road cut into a hill), the line from the
// middle to the flatter side: it rests on the crest and that side's wheels, the other end hanging over the drop
// (Dec 15: tilting along the chord there left every wheel in the air). Only on the hills' own ground: a built ramp's
// eased top (the parking garage's) is a gentle curve the wheels follow, so there the chord is right (check:tilt)
export function restSlope(lo, mid, hi, d, hill = true) {
  const chord = (hi - lo) / (2 * d);
  if (!hill || mid - (hi + lo) / 2 < 0.05) return chord;
  const up = (hi - mid) / d, dn = (mid - lo) / d;
  return Math.abs(up) < Math.abs(dn) ? up : dn;
}
// standing on the hills' ground (terrain.js), not on a ramp or a bridge deck: the ground there has no ledges
const onHill = (x, z, y) => Math.abs(y - terrainAt(x, z)) < 0.1;
const isHill = (x, z, s) => Math.abs(s - terrainAt(x, z)) < 0.05;
const _s = { p: 0, r: 0 };
// Dec 15 (Abdallah: "never go into solid object, any vehicle, tilted physics good for every vehicle"): tilting
// through the centre point is right on an even slope, but in a dip (the foot of a hill, a valley) the ends of a long
// vehicle went into the ground: a tank's tracks by ~0.6 m. restLift is how far to raise the body so that none of
// its contact points (wheels, track ends, skids: x = +-w, z = zf and zb) is below the ground at pitch p and roll r.
// Presentation only, like the tilt: v.pos.y (physics, collisions) stays at the ground under the centre.
export function restLift(v, w, zf, zb, p, r, land) {
  const h = v.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
  const y = v.pos.y, sp = Math.sin(p), sr = Math.sin(r) * Math.cos(p);
  const span = Math.max(Math.abs(zf), Math.abs(zb), w), hill = onHill(v.pos.x, v.pos.z, y);
  let lift = 0;
  const cr = Math.cos(r), cp = Math.cos(p), ss = Math.sin(r) * sp;
  for (const x of [w, -w]) for (const z of [zf, zb]) {
    const u = x * cr, f = x * ss + z * cp;   // where the tilted point is, across and along (the tilt pulls the ends in)
    const g = (land || groundHeightAt)(v.pos.x + lx * u + fx * f, v.pos.z + lz * u + fz * f, y + 0.3);
    if (Math.abs(g - y) > span * STEEP && !(hill && isHill(v.pos.x + lx * u + fx * f, v.pos.z + lz * u + fz * f, g))) continue;   // past a ledge / a wall top: not ground this point stands on
    lift = Math.max(lift, g - (y + x * sr - z * sp));
  }
  return Math.min(Math.max(1.2, span * 0.6), lift);   // (at the foot of a steep bank a bus stands on its back wheels and the bank)
}
// per frame: ease toward the ground's angle (or level out slowly in the air) and pose the vehicle's group
export function groundTilt(v, dt, air) {
  let tp, tr, k, moved = false;
  if (air) { tp = 0; tr = 0; k = 0.8; }
  else {
    const key = v.pos.x * 7.13 + v.pos.z * 3.71 + v.pos.y * 1.9 + v.heading * 11.3;
    if (key !== v._tiltKey || v.gTP === undefined) { groundSlope(v, _s); v._tiltP = _s.p; v._tiltR = _s.r; v._tiltKey = key; moved = true; }
    tp = v._tiltP; tr = v._tiltR; k = 14;
  }
  const f = Math.min(1, k * dt), p0 = v.gTP || 0, r0 = v.gTR || 0;
  v.gTP = p0 + (tp - p0) * f;
  v.gTR = r0 + (tr - r0) * f;
  // the lift for the angle it's at now (still turning toward the slope's), so the eased tilt never dips an end in;
  // the ground pushes it up at once, and it settles back down smoothly
  let tl = 0;
  if (!air) {
    if (moved || Math.abs(v.gTP - p0) > 1e-4 || Math.abs(v.gTR - r0) > 1e-4 || v._tiltL === undefined) {
      const { a, w } = axles(v);
      v._tiltL = restLift(v, v.isBike ? 0 : w, a, -a, v.gTP, v.gTR);   // (a bike: its two wheels, on the centre line)
    }
    tl = v._tiltL;
  }
  const l0 = v.gTL || 0;
  v.gTL = tl > l0 ? tl : l0 + (tl - l0) * Math.min(1, (air ? 3 : 14) * dt);
  v.group.rotation.set(v.gTP, v.heading, v.gTR, "YXZ");
  if (v.gTL > 0.002) v.group.position.y += v.gTL;
}
// Dec 15 (his screenshot: a parked helicopter half buried in a hillside): a helicopter standing on the ground rests
// its skids on it, tilted to the slope like a car, raised where the ground dips. Skids: x = +-1.12, z = -1.5 .. 1.8
// (heli-model.js). Sets out.p, out.r (body pitch and roll) and out.l (lift); land = the height function its physics
// stands on (roofs count), so on a roof or a pad it rests level on the slab.
export function heliRest(v, out, land) {
  const h = v.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
  const y = v.pos.y, W = 1.12, ZF = 1.8, ZB = -1.5, lim = 2.4 * STEEP, hill = onHill(v.pos.x, v.pos.z, y);
  const g = (x, z) => {
    const px = v.pos.x + lx * x + fx * z, pz = v.pos.z + lz * x + fz * z, s = land(px, pz, y + 0.3);
    return Math.abs(s - y) > lim && !(hill && isHill(px, pz, s)) ? null : s;
  };
  const fl = g(W, ZF), fr = g(-W, ZF), bl = g(W, ZB), br = g(-W, ZB);
  const av = (p, q) => (p == null ? q : q == null ? p : (p + q) / 2);
  let hf = av(fl, fr), hb = av(bl, br), hl = av(fl, bl), hr = av(fr, br);
  if (hf == null || hb == null) hf = hb = y;
  if (hl == null || hr == null) hl = hr = y;
  // (the skid ends are about 1.65 m either side of the middle)
  // over a rounded crest (a hill's edge) with the helicopter's middle on it, it balances on the ground under its
  // middle: tangent to the slope there (Dec 15, stage 28 shifted which hillsides check:slopes lands on, and on the
  // edge of a plateau the flatter-side rule left it nearly level with a skid end 1.4 m in the air)
  const tan = (dx, dz, lo, hi, d) => {
    const ch = (hi - lo) / (2 * d), up = (hi - y) / d, dn = (y - lo) / d;
    if (!hill || y - (hi + lo) / 2 < 0.05) return restSlope(lo, y, hi, d, hill);
    const D = 0.6, a = g(dx * D, dz * D), b = g(-dx * D, -dz * D);
    if (a == null || b == null) return restSlope(lo, y, hi, d, hill);
    return Math.max(Math.min(up, dn, ch), Math.min(Math.max(up, dn, ch), (a - b) / (2 * D)));
  };
  out.p = Math.max(-TILT_MAX, Math.min(TILT_MAX, -Math.atan(tan(0, 1, hb, hf, (ZF - ZB) / 2))));
  out.r = Math.max(-TILT_MAX, Math.min(TILT_MAX, Math.atan(tan(1, 0, hr, hl, W))));
  const sp = Math.sin(out.p), sr = Math.sin(out.r) * Math.cos(out.p);
  let lift = 0;
  for (const [x, z, s] of [[W, ZF, fl], [-W, ZF, fr], [W, ZB, bl], [-W, ZB, br]]) if (s != null) lift = Math.max(lift, s - (y + x * sr - z * sp));
  out.l = Math.min(2, lift);
  return out;
}
