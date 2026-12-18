// Minimum translation between oriented vehicle footprints. A row of circles
// can choose the next circle down the row when the two centres coincide.
export function peerBoxHit(a, b, side) {
  const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z;
  const ax = Math.cos(a.heading), az = -Math.sin(a.heading);
  const bx = Math.cos(b.heading), bz = -Math.sin(b.heading);
  const c = Math.abs(ax * bx + az * bz), s = Math.abs(ax * bz - az * bx);
  let pen = Infinity, nx, nz;
  function axis(x, z, span) {
    const d = dx * x + dz * z, overlap = span - Math.abs(d);
    if (overlap <= 0) return false;
    if (overlap < pen) {
      const sign = Math.abs(d) > 1e-5 ? Math.sign(d) : side * (x < -1e-5 || (Math.abs(x) < 1e-5 && z < 0) ? -1 : 1);
      nx = x * sign; nz = z * sign; pen = overlap;
    }
    return true;
  }
  if (!axis(ax, az, a.halfW + c*b.halfW + s*b.halfL) ||
      !axis(-az, ax, a.halfL + s*b.halfW + c*b.halfL) ||
      !axis(bx, bz, b.halfW + c*a.halfW + s*a.halfL) ||
      !axis(-bz, bx, b.halfL + s*a.halfW + c*a.halfL)) return null;
  return { nx, nz, pen, cx: a.pos.x - dx/2, cz: a.pos.z - dz/2 };
}

// A network correction happens after driving physics. Sweep the same body
// circles again on contact so that a teammate cannot push us through a wall.
import { nearColliders, sweepPush } from "./01-city-layout.js";
import { bodyCircles } from "./34-vehicle-physics.js";
const probe = { x: 0, z: 0 };
export function constrainPeerPush(v, px, pz) {
  const r = v.halfW + .2;
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  const reach = v.halfL + v.halfW + Math.hypot(v.pos.x - px, v.pos.z - pz) + 1;
  const walls = nearColliders(px, pz, reach);
  if (!walls.length) return;
  for (const [lat, along, radius] of bodyCircles(v, r, Math.max(0, v.halfL - r))) {
    const x = lat*c + along*s, z = along*c - lat*s;
    probe.x = v.pos.x + x; probe.z = v.pos.z + z;
    for (const wall of walls) {
      if (wall.off || v.pos.y + 1.6 < wall.y0 || v.pos.y > wall.h - .15) continue;
      sweepPush(probe, v.vel, wall, radius, 0, px + x, pz + z);
    }
    v.pos.x = probe.x - x; v.pos.z = probe.z - z;
  }
}
