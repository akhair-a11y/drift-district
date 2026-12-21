// Stage 27.3: gentle terrain. A section can carry a hill (road-net.js sectionDefs: hill) that lifts the ground inside
// its own rectangle and nowhere else: a smooth mound with a flat top (the plateau), flat pads (a lookout), and the
// section's roads cut and filled into it so each road is level side to side and climbs at an even grade along its
// length. Everything is worked out once at load from fixed numbers (no randomness, the same for every player) into a
// height grid; terrainAt() reads it (a bounds check and a bilinear lookup, no per-frame work beyond that).
// groundHeightAt (02-city-build.js) adds it, so cars, police, the player, landings and the car tilt all follow it.
// The ground outside a hill's rectangle stays at 0, so Downtown, the grid roads and every activity spot stay flat.

export const HILLS = [];
const CELL = 2;          // height grid spacing (m)
const SHOULDER = 1.5;    // flat ground either side of a hill road (m past its edge)
const BLEND = 9;         // then the cut or fill slope back to the natural hill (m)
const EASE = 9;          // a road's grade eases in and out over this length at each end (m)

const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// the natural hill: flat top inside q < p, easing down to 0 at q = 1 (q: elliptic distance from the centre)
function baseAt(H, x, z) {
  const q = Math.hypot((x - H.cx) / H.rx, (z - H.cz) / H.rz);
  if (q <= H.p) return H.h;
  if (q >= 1) return 0;
  return H.h * (1 - sstep((q - H.p) / (1 - H.p)));
}
// a road's height at distance s along it: an even grade, eased at both ends so it meets level ground smoothly
export function profileAt(h0, h1, L, s) {
  const E = Math.min(EASE, L / 2.5), g = (h1 - h0) / (L - E);
  if (s <= 0) return h0;
  if (s >= L) return h1;
  if (s < E) return h0 + (g / (2 * E)) * s * s;
  if (s > L - E) return h1 - (g / (2 * E)) * (L - s) * (L - s);
  return h0 + g * (s - E / 2);
}

// called by buildNet once the section's roads exist: S.hill, its rectangle r, its road edges and node heights
export function buildHill(S, r, edges, nodeH) {
  const H = S.hill;
  const roads = [];
  // where a road leaves the hill's rectangle (4 m in from it) its climb is over: it reaches its end height there,
  // so it meets the flat grid road level, inside the rectangle
  const inR = (p) => p[0] > r.x0 + 4 && p[0] < r.x1 - 4 && p[1] > r.z0 + 4 && p[1] < r.z1 - 4;
  for (const e of edges) {
    const h0 = nodeH(e.a), h1 = nodeH(e.b);
    let k0 = 0, k1 = e.pts.length - 1;
    while (k0 < k1 && !inR(e.pts[k0])) k0++;
    while (k1 > k0 && !inR(e.pts[k1])) k1--;
    const sa = e.cum[k0], sb = e.cum[k1];
    e.prof = e.pts.map((p, k) => profileAt(h0, h1, sb - sa, e.cum[k] - sa));
    roads.push(e);
  }
  const nx = Math.ceil((r.x1 - r.x0) / CELL) + 1, nz = Math.ceil((r.z1 - r.z0) / CELL) + 1;
  const T = { id: S.id, x0: r.x0, z0: r.z0, x1: r.x0 + (nx - 1) * CELL, z1: r.z0 + (nz - 1) * CELL, nx, nz, g: new Float32Array(nx * nz), top: H.h, hill: H, roads };
  const near = ROADW / 2 + SHOULDER;
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const x = T.x0 + ix * CELL, z = T.z0 + iz * CELL;
    let h = baseAt(H, x, z);
    // flat pads (a lookout): level at their height, blending out over BLEND
    for (const P of H.pads || []) {
      const dx = Math.max(P.x0 - x, 0, x - P.x1), dz = Math.max(P.z0 - z, 0, z - P.z1), d = Math.hypot(dx, dz);
      const w = 1 - sstep(d / BLEND);
      if (w > 0) h += (P.h - h) * w;
    }
    // the nearest hill road: level with it across the road and its shoulders, then blend back to the hill
    let bd = 1e9, bh = 0;
    for (const e of roads) {
      const P = e.pts;
      for (let k = 1; k < P.length; k++) {
        const ax = P[k - 1][0], az = P[k - 1][1], vx = P[k][0] - ax, vz = P[k][1] - az, L2 = vx * vx + vz * vz;
        if (Math.abs(x - ax) > bd + 4 && Math.abs(x - P[k][0]) > bd + 4) continue;
        const t = L2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2)) : 0;
        const d = Math.hypot(ax + vx * t - x, az + vz * t - z);
        if (d < bd) { bd = d; bh = e.prof[k - 1] + (e.prof[k] - e.prof[k - 1]) * t; }
      }
    }
    if (bd < near + BLEND) { const w = 1 - sstep((bd - near) / BLEND); h += (bh - h) * w; }
    // back to exactly 0 at the rectangle's edge (the grid roads and sidewalks around it stay flat)
    const edge = Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);
    if (edge < 3) h *= Math.max(0, edge / 3);
    T.g[iz * nx + ix] = h < 0.005 ? 0 : h;
  }
  HILLS.push(T);
  return T;
}
let ROADW = 12;
export function setRoadWidth(w) { ROADW = w; }
export function clearHills() { HILLS.length = 0; }

// ground height of the terrain at (x, z): 0 outside every hill
export function terrainAt(x, z) {
  for (let k = 0; k < HILLS.length; k++) {
    const T = HILLS[k];
    if (x <= T.x0 || x >= T.x1 || z <= T.z0 || z >= T.z1) continue;
    const fx = (x - T.x0) / CELL, fz = (z - T.z0) / CELL, ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
    const i = iz * T.nx + ix, g = T.g;
    // the same two triangles per cell as the drawn ground mesh (terrainMesh): split along the cell's diagonal
    if (u + v <= 1) return g[i] + (g[i + 1] - g[i]) * u + (g[i + T.nx] - g[i]) * v;
    return g[i + T.nx + 1] + (g[i + T.nx] - g[i + T.nx + 1]) * (1 - u) + (g[i + 1] - g[i + T.nx + 1]) * (1 - v);
  }
  return OUTSIDE_FN ? OUTSIDE_FN(x, z, OUTSIDE) : OUTSIDE;
}
// stage 28: past the new city's ground grid is open sea (its bed); 0 on the old map
let OUTSIDE = 0, OUTSIDE_FN = null;
export function setOutside(y) { OUTSIDE = y; }
// online plan 41.1: the open sea's bed past the grid can vary (sea-far.js: deeper further out south and east);
// fn(x, z, base) gets the flat bed set above and returns the bed there. Only points off the ground grid ask it.
export function setOutsideFn(fn) { OUTSIDE_FN = fn; }
export const terrainCell = CELL;
