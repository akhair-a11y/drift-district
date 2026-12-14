// Stage 27 redevelopment: the new map's edge is its coast. Cars, bikes and people on the land are stopped at the
// water's edge (the LAND outline of world-plan.js), the way the old square map's barrier stopped them at its edge.
// coastPush(x, z, r) says how to move a body of radius r at (x, z) back so it stays r inside the coast, or null.
import { inPoly } from "./world-layout.js";
import { LAND } from "./world-plan.js";
import { NET, nearestRoad } from "./road-net.js";

const SEG = [];   // [ax, az, bx, bz] per coast segment
const CELLS = new Map(), CS = 40;   // segments by 40 m cell (a body only looks at the cells round it)
function init() {
  for (let k = 0; k < LAND.length; k++) {
    const [ax, az] = LAND[k], [bx, bz] = LAND[(k + 1) % LAND.length], s = [ax, az, bx, bz];
    SEG.push(s);
    const x0 = Math.floor((Math.min(ax, bx) - 20) / CS), x1 = Math.floor((Math.max(ax, bx) + 20) / CS);
    const z0 = Math.floor((Math.min(az, bz) - 20) / CS), z1 = Math.floor((Math.max(az, bz) + 20) / CS);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const key = i + "," + j; if (!CELLS.has(key)) CELLS.set(key, []); CELLS.get(key).push(s); }
  }
}
const OUT = { nx: 0, nz: 0, pen: 0 };
export function coastPush(x, z, r) {
  if (!SEG.length) init();
  const segs = CELLS.get(Math.floor(x / CS) + "," + Math.floor(z / CS));
  const inside = inPoly(x, z, LAND);
  if (inside && !segs) return null;   // well inside: no coast near
  let best = Infinity, qx = 0, qz = 0;
  for (const [ax, az, bx, bz] of segs || SEG) {
    const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz;
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2)) : 0;
    const px = ax + vx * t, pz = az + vz * t, d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; qx = px; qz = pz; }
  }
  if (inside && best >= r) return null;
  // a road (or its sidewalk) is land, whatever the outline says: a quay road by the marina never stops you
  const q = nearestRoad(x, z, 12);
  if (q && q.d < NET.edges[q.e].w / 2 + (NET.edges[q.e].walk || 0)) return null;
  const d = Math.max(best, 1e-4);
  OUT.nx = inside ? (x - qx) / d : (qx - x) / d;   // toward the land
  OUT.nz = inside ? (z - qz) / d : (qz - z) / d;
  OUT.pen = inside ? r - best : best + r;
  return OUT;
}
