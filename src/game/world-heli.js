// Stage 27 (new map): the helicopter race routes, worked out from the road network and the buildings as built.
// A route starts on a heliport's apron, follows the roads between the places it names (rings over the road every
// `step` metres) and ends on its last ring. Each ring is raised until it has room round it (9 m to any wall that
// reaches its height) and every line between rings clears the roofs by 4.5 m (scripts/check-heliroute.mjs).
import { nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { routeBetween } from "./road-net.js";
import { terrainAt } from "./terrain.js";
import { WORLD } from "./world-net.js";

const OPEN = 9.6, LINE = 4.6;
// tallest solid within rad of (x, z) (its box overlapping the square round the point)
function top(x, z, rad) {
  let h = 0;
  for (const c of nearColliders(x, z, rad + 2)) if (x + rad >= c.x0 && x - rad <= c.x1 && z + rad >= c.z0 && z - rad <= c.z1) h = Math.max(h, c.h);
  return h;
}
// the lowest height at (x, z) with OPEN metres sideways to every wall that reaches it
function openY(x, z, y) {
  for (let it = 0; it < 12; it++) {
    let need = 0;
    for (const c of nearColliders(x, z, OPEN + 2)) {
      const d = Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.z0 - z, 0, z - c.z1));
      if (d < OPEN && c.h > y - 3.2) need = Math.max(need, c.h + 3.4);
    }
    if (need <= y) return y;
    y = need;
  }
  return y;
}
export const heliSite = (id) => WORLD.sites.find((S) => S.id === id);

// spec: { from: heliport site id, via: [site id or [x, z]], base: height over the ground, step, end: "pad" (the
// last ring low over that heliport) }
export function heliRoute(spec) {
  const S0 = heliSite(spec.from), padY = S0.y || 0;
  const at = (v) => (typeof v === "string" ? [heliSite(v)?.x ?? WORLD.sites.find((q) => q.id === v).x, heliSite(v)?.z ?? WORLD.sites.find((q) => q.id === v).z] : v);
  const pts = [];
  let prev = [S0.x, S0.z];
  for (const v of spec.via) {
    const t = at(v), r = routeBetween(prev[0], prev[1], t[0], t[1]);
    if (r) for (const p of r.pts) { const l = pts[pts.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 0.5) pts.push(p); }
    prev = t;
  }
  // rings along the path, every step metres from 60 m out
  const rings = [], step = spec.step || 95;
  let acc = 0, next = 60;
  for (let k = 1; k < pts.length; k++) {
    const [ax, az] = pts[k - 1], [bx, bz] = pts[k], L = Math.hypot(bx - ax, bz - az);
    while (acc + L >= next) {
      const u = (next - acc) / L, x = ax + (bx - ax) * u, z = az + (bz - az) * u;
      rings.push({ x, z, y: terrainAt(x, z) + spec.base, fixed: false });
      next += step;
    }
    acc += L;
  }
  // the last ring: over the end place (a heliport: low over its pad)
  const last = at(spec.via[spec.via.length - 1]), ES = typeof spec.via[spec.via.length - 1] === "string" ? heliSite(spec.via[spec.via.length - 1]) : null;
  while (rings.length && Math.hypot(rings[rings.length - 1].x - last[0], rings[rings.length - 1].z - last[1]) < step * 0.6) rings.pop();
  rings.push({ x: last[0], z: last[1], y: ES && spec.end === "pad" ? (ES.y || 0) + 12 : terrainAt(last[0], last[1]) + spec.base, fixed: ES && spec.end === "pad" });
  for (const R of rings) R.y = openY(R.x, R.z, Math.max(R.y, top(R.x, R.z, 2) + 3.4));
  // every line (from the first start slot, over the apron) clears the roofs: raise the free end(s) by the shortfall
  const start = { x: S0.x - 6, z: S0.z + 7, y: padY + 16, fixed: true };
  for (let pass = 0; pass < 10; pass++) {
    let changed = false;
    const all = [start, ...rings];
    for (let k = 1; k < all.length; k++) {
      const a = all[k - 1], b = all[k], L = Math.hypot(b.x - a.x, b.z - a.z);
      let short = 0;
      for (let s = 0; s <= L; s += 1.5) {
        const u = L > 0 ? s / L : 0, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, y = a.y + (b.y - a.y) * u;
        short = Math.max(short, Math.max(top(x, z, 4.2), landHeightAt(x, z, y)) + LINE - y);
      }
      if (short > 0.01) {
        const free = [a, b].filter((q) => !q.fixed);
        for (const q of free.length ? free : [b]) q.y += short * (free.length === 1 ? 2 : 1) + 0.5;
        changed = true;
      }
    }
    for (const R of rings) R.y = openY(R.x, R.z, R.y);
    if (!changed) break;
  }
  return { x: S0.x, z: S0.z, y: padY, rings: rings.map((R) => [R.x, R.z, Math.round(R.y)]) };
}
