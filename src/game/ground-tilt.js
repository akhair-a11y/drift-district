// Cars and bikes tilt with the ground under their wheels (fix Dec 14, 2026: "when you go up the ramp, it's not
// tilting like an actual car"). The ground height is sampled under the front and rear axles and the left and right
// wheels; the whole vehicle (body and wheels) pitches and rolls to match, eased so a ramp's start and top round off.
// The vehicle's position, collisions and physics don't change: v.pos.y already follows the ground at its centre.
// In the air it keeps the angle it left the ramp with and slowly levels out. Online, friends' cars use the same
// function on their own copy of the city, so no extra data is sent.
import { groundHeightAt } from "./02-city-build.js";

export const TILT_MAX = 0.6;          // about 34 degrees: steeper than any ramp
const STEEP = 0.75;                    // a sample this much steeper than the ramp (off a ledge, a wall) is ignored
function axles(v) {
  if (v._axles) return v._axles;
  let a = 0, w = 0, n = 0;
  for (const wh of v.wheels || []) { a += Math.abs(wh.g.position.z); w += Math.abs(wh.g.position.x); n++; }
  return (v._axles = { a: n ? Math.max(0.5, a / n) : (v.halfL || 2) * 0.62, w: n ? Math.max(0.3, w / n) : (v.halfW || 0.9) * 0.8 });
}
// the pitch (nose up is negative, three.js X) and roll (left side up is positive, Z) of the ground under v
export function groundSlope(v, out) {
  const { a, w } = axles(v);
  const h = v.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
  const y = v.pos.y, x0 = v.pos.x, z0 = v.pos.z;
  // a sample past a ledge (the top of a ramp, a kerb drop) carries the slope on from the other side, like the wheel
  // still on the ground would; with nothing usable on either side the vehicle stays level that way
  const g = (dx, dz, r) => { const s = groundHeightAt(x0 + dx, z0 + dz, y + 0.3); return Math.abs(s - y) > r * STEEP ? null : s; };
  const pair = (p, q) => (p == null && q == null ? [y, y] : p == null ? [2 * y - q, q] : q == null ? [p, 2 * y - p] : [p, q]);
  const [hf, hb] = pair(g(fx * a, fz * a, a), g(-fx * a, -fz * a, a));
  const [hl, hr] = pair(g(lx * w, lz * w, w), g(-lx * w, -lz * w, w));
  out.p = Math.max(-TILT_MAX, Math.min(TILT_MAX, -Math.atan2(hf - hb, 2 * a)));
  out.r = Math.max(-TILT_MAX, Math.min(TILT_MAX, Math.atan2(hl - hr, 2 * w)));
  return out;
}
const _s = { p: 0, r: 0 };
// per frame: ease toward the ground's angle (or level out slowly in the air) and pose the vehicle's group
export function groundTilt(v, dt, air) {
  let tp, tr, k;
  if (air) { tp = 0; tr = 0; k = 0.8; }
  else {
    const key = v.pos.x * 7.13 + v.pos.z * 3.71 + v.pos.y * 1.9 + v.heading * 11.3;
    if (key !== v._tiltKey || v.gTP === undefined) { groundSlope(v, _s); v._tiltP = _s.p; v._tiltR = _s.r; v._tiltKey = key; }
    tp = v._tiltP; tr = v._tiltR; k = 14;
  }
  const f = Math.min(1, k * dt);
  v.gTP = (v.gTP || 0) + (tp - (v.gTP || 0)) * f;
  v.gTR = (v.gTR || 0) + (tr - (v.gTR || 0)) * f;
  v.group.rotation.set(v.gTP, v.heading, v.gTR, "YXZ");
}
