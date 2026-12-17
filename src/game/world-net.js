// Stage 27 redevelopment: the new city's road network (NET of road-net.js) built from the master layout
// (world-layout.js). Junctions become nodes and roads edges (with their own width, class and height profile);
// a dead end gets a node, and a turning circle when the plan asks for one; a roundabout becomes a one-way ring
// (anticlockwise seen from above, so you keep right) with every road meeting it at its own junction on the ring.
// Footpaths and the promenade are not in the network (people walk them; cars don't drive them).
import { NET, addEdge, addNode, bulbPts } from "./road-net.js";
import { channelAt, layoutWorld } from "./world-layout.js";
import { HILLS, clearHills, setOutside } from "./terrain.js";

export let WORLD = null;   // the whole layout (ground, sites, lots, trees ...) for the builders

const ARC = 2;   // ring sampling (m)
export function buildWorldNet() {
  WORLD = layoutWorld();
  const { edges, nodes, roundabouts } = WORLD;
  const nodeOf = new Map();
  const rbs = new Set(roundabouts.map((R) => R.node));   // a roundabout's centre is no junction: its roads end on the ring
  for (const n of nodes) { if (rbs.has(n.id)) continue; const m = addNode(n.x, n.z); m.y = n.y; m.name = n.id; nodeOf.set(n.id, m); }
  // roundabouts: cut every road meeting the junction where it reaches the ring
  const ring = new Map();   // plan node name -> { R, x, z, ends: [{ node, ang }] }
  for (const R of roundabouts) ring.set(R.node, { R: R.r, x: R.x, z: R.z, ends: [] });
  const trimmed = edges.filter((e) => !e.noCars).map((e) => {
    let pts = e.pts, ys = e.y, a = e.a, b = e.b;
    const cut = (end) => {
      const name = end === 0 ? a : b, Rg = name && ring.get(name);
      if (!Rg) return null;
      const idx = end === 0 ? pts.findIndex(([x, z]) => Math.hypot(x - Rg.x, z - Rg.z) >= Rg.R) : pts.length - 1 - [...pts].reverse().findIndex(([x, z]) => Math.hypot(x - Rg.x, z - Rg.z) >= Rg.R);
      const [x, z] = pts[idx], ang = Math.atan2(z - Rg.z, x - Rg.x), px = Rg.x + Math.cos(ang) * Rg.R, pz = Rg.z + Math.sin(ang) * Rg.R;
      const n = addNode(px, pz); n.y = ys[idx]; n.ring = name;
      Rg.ends.push({ node: n, ang });
      if (end === 0) { pts = [[px, pz], ...pts.slice(idx + 1)]; ys = [ys[idx], ...ys.slice(idx + 1)]; }
      else { pts = [...pts.slice(0, idx), [px, pz]]; ys = [...ys.slice(0, idx), ys[idx]]; }
      return n;
    };
    const A = cut(0), B = cut(1);
    return { e, pts, ys, A, B };
  });
  for (const { e, pts, ys, A, B } of trimmed) {
    let na = A || (e.a ? nodeOf.get(e.a) : null), nb = B || (e.b ? nodeOf.get(e.b) : null);
    if (!na) { na = addNode(pts[0][0], pts[0][1]); na.y = ys[0]; na.deadEnd = true; }
    if (!nb) { nb = addNode(pts[pts.length - 1][0], pts[pts.length - 1][1]); nb.y = ys[ys.length - 1]; nb.deadEnd = true; }
    const E = addEdge(na, nb, pts.map((p) => [p[0], p[1]]), "world");
    E.w = e.w; E.cls = e.cls; E.lanes = e.lanes; E.walk = e.walk; E.name = e.name; E.ys = ys;
    if (e.tunnel) E.tunnel = e.tunnel;
    if (e.bridge) {   // stage 28: the samples on a bridge (over water: the ground under them is never levelled)
      const on = new Uint8Array(e.pts.length);
      for (const [i0, i1] of e.bridge) for (let i = i0; i <= i1; i++) on[i] = 1;
      E.bridgeK = pts.map((p) => { const i = e.pts.indexOf(p); return i >= 0 ? on[i] : 0; });
      E.deckTop = e.deckTop;
    }
    if (e.cls === "dirt") E.noTraffic = true;
    if (e.bulb && nb.deadEnd) {   // a cul-de-sac: a one-way loop round a turning circle off the end
      const L = pts.length - 1, ux = pts[L][0] - pts[L - 1][0], uz = pts[L][1] - pts[L - 1][1], ul = Math.hypot(ux, uz) || 1;
      const lp = bulbPts(nb, [ux / ul, uz / ul], 3, e.bulb, 8), le = addEdge(nb, nb, lp, "world");
      le.loop = { x: le._c[0], z: le._c[1], r: e.bulb }; delete le._c;
      le.oneway = 1; le.w = e.w; le.cls = e.cls; le.lanes = 1; le.walk = e.walk; le.name = e.name; le.ys = lp.map(() => nb.y);
    }
  }
  // the rings: arcs between neighbouring ends, anticlockwise on the map (angle falling, as z grows south)
  for (const [name, Rg] of ring) {
    Rg.ends.sort((p, q) => q.ang - p.ang);
    for (let k = 0; k < Rg.ends.length; k++) {
      const p = Rg.ends[k], q = Rg.ends[(k + 1) % Rg.ends.length];
      let span = p.ang - q.ang; if (span <= 0) span += 2 * Math.PI;
      const n = Math.max(2, Math.ceil((span * Rg.R) / ARC)), pts = [];
      for (let i = 0; i <= n; i++) { const t = p.ang - (span * i) / n; pts.push([Rg.x + Math.cos(t) * Rg.R, Rg.z + Math.sin(t) * Rg.R]); }
      pts[0] = [p.node.x, p.node.z]; pts[n] = [q.node.x, q.node.z];
      const E = addEdge(p.node, q.node, pts, "world");
      E.oneway = 1; E.w = 9; E.cls = "ring"; E.lanes = 1; E.walk = 0; E.name = ""; E.ring = name; E.ys = pts.map((_, i) => p.node.y + ((q.node.y - p.node.y) * i) / n);
    }
    const c = nodeOf.get(name);
    if (c) c.island = { x: Rg.x, z: Rg.z, r: Rg.R - 5 };   // the plan junction stays as the island's centre, with no roads
  }
  NET.world = WORLD;
  // how far back from a junction traffic stops: past the widest road meeting it (07-traffic.js trimAt)
  for (const n of NET.nodes) if (n.arms.length > 2) n.trim = Math.max(...n.arms.map((m) => NET.edges[m.e].w)) / 2 + 2.2;
  buildWorldGround();
}

// one height grid over the whole new city (terrain.js reads it: terrainAt): the natural ground of the plan, with every
// road level across its width and sidewalks at its profile height, blending back to the ground over BLEND metres
const CELL = 2, BLEND = 10, GB = 8;
function buildWorldGround() {
  clearHills();
  const { BOUNDS } = WORLD.plan, x0 = BOUNDS.x0 - 40, z0 = BOUNDS.z0 - 40;
  const nx = Math.ceil((BOUNDS.x1 + 40 - x0) / CELL) + 1, nz = Math.ceil((BOUNDS.z1 + 40 - z0) / CELL) + 1;
  // road samples in bins: [x, z, y, half width incl. sidewalk]
  const bins = new Map(), key = (i, j) => i * 4096 + j;
  for (const e of NET.edges) {
    const half = e.w / 2 + (e.walk || 0) + 0.8;
    const bk = e.bridgeK;
    for (let k = 0; k < e.pts.length; k++) {
      // stage 28: a bridge span levels nothing (the water stays under it); the segment leading onto a span levels
      // only up to its end (the abutment), not round past it into the water
      if (bk && (bk[k] || (k > 0 && bk[k - 1]))) continue;
      const P = e.pts[k], s = [P[0], P[1], e.ys ? e.ys[k] : 0, half, k > 0 ? e.pts[k - 1] : null, k > 0 ? e.ys[k - 1] : 0];
      // its box, grown by its reach: a ground point outside it gets no pull from this sample (skipped, same result)
      // a raised approach to a bridge gets a wider, gentler embankment (a steep side would throw a car that hits it)
      const yTop = Math.max(s[2], s[5]), bl = bk ? Math.min(26, BLEND + 4 * Math.max(0, yTop - 0.5)) : BLEND;
      const Q = k > 0 ? e.pts[k - 1] : P, reach = half + bl;
      s.push(Math.min(P[0], Q[0]) - reach, Math.max(P[0], Q[0]) + reach, Math.min(P[1], Q[1]) - reach, Math.max(P[1], Q[1]) + reach);
      s.push(bk ? (k + 1 < bk.length && bk[k + 1] ? 1 : 0) | (k > 1 && bk[k - 2] ? 2 : 0) : 0);   // 1: P abuts a span, 2: prev does
      s.push(bl);
      const i = Math.floor(P[0] / GB) + 2048, j = Math.floor(P[1] / GB) + 2048, ex = Math.ceil((bl - BLEND) / GB);   // a wider one reaches more bins
      for (let a = i - ex; a <= i + ex; a++) for (let c = j - ex; c <= j + ex; c++) { let b = bins.get(key(a, c)); if (!b) bins.set(key(a, c), (b = [])); b.push(s); }
    }
  }
  const T = { id: "world", x0, z0, x1: x0 + (nx - 1) * CELL, z1: z0 + (nz - 1) * CELL, nx, nz, g: new Float32Array(nx * nz), top: 0, world: true, road: new Uint8Array(nx * nz) };   // road: 1 where a road levels the ground (the drawn ground keeps those points exact)
  const R = Math.ceil((14 + BLEND) / GB);
  // site pads: each place on land stands on level ground (a kept place at its lowest corner, so nothing is buried;
  // a new one at its centre's height), blended into the hills; roads are levelled after, so they win where they meet
  const SEA = WORLD.plan.SEA_Y, PADB = 8;
  const pads = [];
  for (const S of WORLD.sites) {
    const c = WORLD.ground(S.x, S.z);
    if (c < SEA + 0.5) continue;   // the pier and the marina stand in the water
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => WORLD.ground(S.x + (a * S.w) / 2, S.z + (b * S.d) / 2));
    S.y = Math.max(0, S.keep ? Math.min(...corners) : c);
    S.y = Math.round(S.y * 10) / 10;
    pads.push(S);
  }
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const x = x0 + ix * CELL, z = z0 + iz * CELL;
    let h = WORLD.ground(x, z);
    let pw = 0, py = 0;
    for (const S of pads) {
      if (Math.abs(x - S.x) > S.w / 2 + 1 + PADB || Math.abs(z - S.z) > S.d / 2 + 1 + PADB) continue;   // out of its reach
      const dx = Math.max(0, Math.abs(x - S.x) - S.w / 2 - 1), dz = Math.max(0, Math.abs(z - S.z) - S.d / 2 - 1), d = Math.hypot(dx, dz);
      const w = d <= 0 ? 1 : d >= PADB ? 0 : 1 - sstep(d / PADB);
      if (w > pw) { pw = w; py = S.y; }
    }
    if (pw > 0) h += (py - h) * pw;
    let bw = 0, bh = 0, bd = 1e9;   // strongest road pull, its height, and how far that road is (on a road: the nearest point of it)
    const bi = Math.floor(x / GB) + 2048, bj = Math.floor(z / GB) + 2048;
    for (let i = bi - R; i <= bi + R; i++) for (let j = bj - R; j <= bj + R; j++) {
      const b = bins.get(key(i, j)); if (!b) continue;
      for (let q = 0; q < b.length; q++) {
        const sm = b[q];
        if (x < sm[6] || x > sm[7] || z < sm[8] || z > sm[9]) continue;
        const px = sm[0], pz = sm[1], py = sm[2], half = sm[3], prev = sm[4], pyPrev = sm[5];
        let d, y;
        if (prev) {   // distance to the segment prev -> p
          const vx = px - prev[0], vz = pz - prev[1], L2 = vx * vx + vz * vz;
          const tr = L2 > 0 ? ((x - prev[0]) * vx + (z - prev[1]) * vz) / L2 : 0;
          // past an abutment: over the water, except a shelf one grid cell deep under the deck's first metres (the
          // ground meets the deck at the abutment's height; without it the cell there takes the road behind and
          // the road dips just before the deck: a 0.3 m lip a car or tank drives into)
          const over = sm[10] & 1 && tr > 1 ? (tr - 1) : sm[10] & 2 && tr < 0 ? -tr : 0;
          if (over && over * Math.sqrt(L2) > ABUT) continue;
          const t = Math.max(0, Math.min(1, tr));
          d = Math.hypot(prev[0] + vx * t - x, prev[1] + vz * t - z); y = pyPrev + (py - pyPrev) * t;
        } else { d = Math.hypot(px - x, pz - z); y = py; }
        const bl = sm[11], w = d <= half ? 1 : d >= half + bl ? 0 : 1 - sstep((d - half) / bl);
        if (w > bw || (w === bw && d < bd)) { bw = w; bh = y; bd = d; }
      }
    }
    if (bw > 0) h += (bh - h) * bw;
    if (bw > 0.02) T.road[iz * nx + ix] = 1;
    // stage 28: a channel keeps its full width and depth past a bridge's abutments (their levelling reaches 10 m out)
    if (bw > 0) { const c = channelAt(x, z, WORLD.plan, 30); if (c && c.d < c.C.w / 2) h = Math.min(h, SEA - 0.1 - Math.min((c.C.w / 2 - c.d) * 0.6, c.C.depth - 0.1)); }
    T.g[iz * nx + ix] = Math.abs(h) < 0.005 ? 0 : h;
  }
  // Cut high banks back under the bridge. Keep the channel depth, and
  // feather the cut beyond the rail so a bank cannot pierce a traffic lane.
  for (const e of NET.edges) if (e.bridgeK) {
    const half = e.w / 2 + (e.walk || 0) + 2;
    for (let k = 1; k < e.pts.length; k++) {
      if (!e.bridgeK[k] && !e.bridgeK[k - 1]) continue;
      const [ax, az] = e.pts[k - 1], [bx, bz] = e.pts[k];
      const dx = bx - ax, dz = bz - az, alongX = Math.abs(dx) > Math.abs(dz);
      const r = Math.ceil((half + 6 + Math.hypot(dx, dz)) / CELL);
      const cx = Math.round((ax - x0) / CELL), cz = Math.round((az - z0) / CELL);
      for (let i = Math.max(0, cx - r); i <= Math.min(nx - 1, cx + r); i++)
        for (let j = Math.max(0, cz - r); j <= Math.min(nz - 1, cz + r); j++) {
          const x = x0 + i * CELL, z = z0 + j * CELL;
          const t = alongX ? (x - ax) / dx : (z - az) / dz;
          if (t < 0 || t > 1) continue;
          const off = Math.hypot(x - ax - dx * t, z - az - dz * t);
          const limit = e.ys[k - 1] + (e.ys[k] - e.ys[k - 1]) * t - 0.04;
          const idx = j * nx + i;
          T.g[idx] -= Math.max(0, T.g[idx] - limit) * (1 - sstep((off - half) / 6));
        }
    }
  }
  HILLS.push(T);
  setOutside(SEA - 7.5);   // past the grid: the open sea's bed (world-layout.js ground reaches it 40 m out)
  WORLD.groundGrid = T;
}
const ABUT = 2.6;   // the abutment shelf (m), a little more than one ground cell
const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
