// Road network (stage 27.1): every road as a graph of junctions (nodes) and roads between them (edges), each road a
// polyline, so roads can curve, meet at an angle or end in a T. The old 14 x 14 grid is built into it first, then
// "sections" redraw parts of the map: a section drops grid roads/junctions and adds curved roads.
// Traffic, police, GPS, the maps and the street dressing all read this instead of assuming a grid.
// Built once at load from fixed data (no randomness), so every player has the same roads.
import { BLOCK, CELL, HALF, N, ROAD, roadPos } from "./01-city-layout.js";
import { buildHill, clearHills, setRoadWidth } from "./terrain.js";
import { NEWMAP } from "./map-mode.js";
import { buildWorldNet } from "./world-net.js";

export const NET = { nodes: [], edges: [], gridNode: [], sections: [], bins: new Map(), built: false };
const BIN = 16, SAMPLE = 2;   // spatial bins (m) and polyline spacing for curves (m)

// ---- sections: parts of the map with their own roads (more come with stages 27.2 to 27.4) ----
// blocks: the city blocks the section takes over (no grid buildings there); drop: grid junctions removed with all
// their roads; dropEdges: single grid roads removed ([i, j, i2, j2]); nodes: new junctions (offsets from a grid
// junction); roads: curves (cubic, from node a leaving along t0 to node b arriving along t1, handle lengths k0, k1)
function sectionDefs() {
  const X = (i) => roadPos[i], Z = (j) => roadPos[j];
  return [{
    id: "sunset-bends", name: "SUNSET BENDS",
    blocks: [[5, 11], [6, 11], [5, 12], [6, 12]],
    drop: [[6, 12]],
    nodes: { C: [X(6), Z(12) + 2] },
    roads: [
      { a: [6, 11], b: "C", t0: [0, 1], t1: [0.27, 1], k0: 17, k1: 17 },      // S-bend north: swings west ...
      { a: "C", b: [6, 13], t0: [0.27, 1], t1: [0, 1], k0: 15, k1: 15 },      // ... then east, back into the junction
      { a: [5, 12], b: "C", t0: [1, 0.3], t1: [1, -0.27], k0: 15, k1: 15 },     // sweeping side road: a T on the bend
    ],
    probe: [[6, 11], [0, -1], [6, 13], [0, 1]],
  }, ...sections272(X, Z), ...sections273(X, Z)];
}
// stage 27.3: the natural side of the city. Vista Ridge: a hill south of Downtown with a scenic road over its top
// (up from the west, along the ridge past the villas and the lookout, down the east side), and Mirror Lake: a
// lakeside park in the south-west corner. A node's third number is its height (m) on a hill; grid junctions are 0.
// hill: the mound (centre, radii, flat top inside fraction p, height h) and flat pads (the lookout).
// noTraffic: the hill's roads carry no traffic (traffic drives at street level); park: no houses, more trees
function sections273(X, Z) {
  return [{
    id: "vista-ridge", name: "VISTA RIDGE",
    blocks: [[6, 0], [7, 0], [8, 0], [9, 0], [6, 1], [7, 1], [8, 1], [9, 1]],
    drop: [[7, 1], [8, 1], [9, 1]],
    hill: { cx: 46, cz: -277, rx: 82, rz: 36, p: 0.55, h: 6, pads: [{ x0: 30, x1: 60, z0: -258, z1: -251, h: 6 }] },
    noTraffic: true,
    split: [[9, 2, 10, 2, 0.62, "N1"]],
    nodes: { RW: [26, -267, 6], RE: [56, -267, 6], E1: [100, -259, 2.1] },
    roads: [
      { a: [6, 1], b: "RW", t0: [1, 0.12], t1: [1, 0.05], k0: 26, k1: 22 },      // up the west side
      { a: "RW", b: "RE", t0: [1, 0.05], t1: [1, -0.05], k0: 18, k1: 18 },        // along the ridge, past the lookout
      { a: "RE", b: "E1", t0: [1, -0.05], t1: [0.8, 0.6], k0: 18, k1: 14 },         // down the east side, a wide bend ...
      { a: "E1", b: "N1", t0: [0.8, 0.6], t1: [0, 1], k0: 14, k1: 14 },               // ... and north, a T into the street below
    ],
    probe: [[6, 1], [-1, 0], [10, 2], [1, 0]],
    gps: [45, -254.5],                                                            // the lookout (GPS / map list, 27.4)
  }, {
    id: "mirror-lake", name: "MIRROR LAKE",
    blocks: [[0, 0], [1, 0], [0, 1], [1, 1]],
    drop: [[1, 1]],
    park: true,
    lake: { x: X(1), z: Z(1), rx: 25, rz: 19 },
    gps: [X(1) + Math.cos(0.37 * Math.PI) * 30, Z(1) + Math.sin(0.37 * Math.PI) * 24],   // the beach (27.4)
    roads: [],
  }];
}
// stage 27.2: Sunset Heights' suburbs get winding streets, cul-de-sacs and a diagonal parkway
function sections272(X, Z) {
  return [{
    // north-west corner: a winding street through the trees, a side street in at an angle, a cul-de-sac
    id: "pine-hollow", name: "PINE HOLLOW",
    blocks: [[0, 11], [1, 11], [0, 12], [1, 12], [0, 13], [1, 13]],
    drop: [[1, 12], [1, 13]],
    nodes: { H: [X(1) + 14, Z(12) + 38] },
    roads: [
      { a: [1, 11], b: "H", t0: [0, 1], t1: [0, 1], k0: 30, k1: 30 },          // a lazy S north through the trees
      { a: "H", b: [1, 14], t0: [0, 1], t1: [0, 1], k0: 22, k1: 22 },
      { a: [2, 13], b: "H", t0: [-1, -0.1], t1: [-1, -0.15], k0: 10, k1: 10 },     // side street in from the east: a T
      { a: "H", bulb: { stem: 20, r: 9, f: 10 }, u: [-1, 0] },                 // across, west into a cul-de-sac
    ],
    probe: [[1, 11], [0, -1], [2, 13], [1, 0]],
  }, {
    // south edge: a long crescent dipping toward the beach, a T in from the north, a cul-de-sac off the cross street
    id: "willow-crescent", name: "WILLOW CRESCENT",
    blocks: [[2, 0], [3, 0], [4, 0], [2, 1], [3, 1], [4, 1]],
    drop: [[3, 1], [4, 1]],
    nodes: { W: [X(4) - 6, Z(1) - 24] },
    roads: [
      { a: [2, 1], b: "W", t0: [1, 0], t1: [1, -0.05], k0: 34, k1: 30 },
      { a: "W", b: [5, 1], t0: [1, -0.05], t1: [1, 0], k0: 24, k1: 28 },
      { a: [4, 2], b: "W", t0: [0, -1], t1: [-0.25, -1], k0: 18, k1: 14 },
      { a: [3, 2], bulb: { stem: 14, r: 9, f: 10 }, u: [0, -1] },
    ],
    probe: [[2, 1], [0, 1], [5, 1], [1, 0]],   // in from the north (the park west of it has no road)
  }, {
    // east side: Eastridge Parkway, a long sweeping diagonal from one grid road to the next, crossing streets at an angle
    id: "eastridge", name: "EASTRIDGE",
    blocks: [[11, 3], [12, 3], [11, 4], [12, 4], [11, 5], [12, 5], [11, 6], [12, 6]],
    drop: [[12, 4], [12, 5], [12, 6]],
    split: [[11, 3, 11, 4, 0.5, "S1"], [13, 6, 13, 7, 0.5, "S2"], [13, 3, 13, 4, 0.63, "S3"], [11, 6, 11, 7, 0.37, "S4"]],
    nodes: { D1: [X(12) - 15, Z(4) + 23], D2: [X(12) + 15, Z(6) - 23] },
    roads: [
      { a: "S1", b: "D1", t0: [1, 0.15], t1: [0.55, 0.83], k0: 26, k1: 24 },     // the parkway: a long sweep corner to corner
      { a: "D1", b: "D2", t0: [0.55, 0.83], t1: [0.55, 0.83], k0: 18, k1: 18 },
      { a: "D2", b: "S2", t0: [0.55, 0.83], t1: [1, 0.15], k0: 24, k1: 26 },
      { a: "D1", b: "S3", t0: [0.83, -0.55], t1: [1, -0.3], k0: 24, k1: 24 },     // cross streets meet it square
      { a: "D2", b: "S4", t0: [-0.83, 0.55], t1: [-1, 0.3], k0: 24, k1: 24 },
    ],
    probe: [[11, 3], [-1, 0], [13, 7], [1, 0]],
  }];
}

const norm = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };

export function addNode(x, z, gi = -1, gj = -1) {
  const n = { id: NET.nodes.length, x, z, gi, gj, arms: [] };
  NET.nodes.push(n);
  return n;
}
export function addEdge(a, b, pts, kind) {
  const cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
  const e = { id: NET.edges.length, a: a.id, b: b.id, pts, cum, len: cum[cum.length - 1], kind, w: ROAD, minR: minRadius(pts) };
  if (pts._c) e._c = pts._c;
  NET.edges.push(e);
  a.arms.push({ e: e.id, end: 0 });
  b.arms.push({ e: e.id, end: 1 });
  return e;
}
// tightest bend along a polyline (m): Infinity for a straight road (traffic slows for bends by it)
function minRadius(P) {
  let r = Infinity;
  for (let k = 1; k < P.length - 1; k++) {
    const ax = P[k][0] - P[k - 1][0], az = P[k][1] - P[k - 1][1], bx = P[k + 1][0] - P[k][0], bz = P[k + 1][1] - P[k][1];
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz), ang = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz));
    if (ang > 1e-4) r = Math.min(r, (la + lb) / 2 / ang);
  }
  return r;
}
// centre line of a cul-de-sac (see buildNet): stem out, fillet right (radius f), round the circle (radius r) the long
// way, fillet back, stem home. Sampled every 0.5 m so a heading never steps more than a few degrees
export function bulbPts(A, u, stem, r, f) {
  const rv = [-u[1], u[0]], P0 = [A.x + u[0] * stem, A.z + u[1] * stem], dC = Math.sqrt((r + f) ** 2 - f * f);
  const C = [P0[0] + u[0] * dC, P0[1] + u[1] * dC], F1 = [P0[0] + rv[0] * f, P0[1] + rv[1] * f], F2 = [P0[0] - rv[0] * f, P0[1] - rv[1] * f];
  const rot = (v, t) => [v[0] * Math.cos(t) - v[1] * Math.sin(t), v[0] * Math.sin(t) + v[1] * Math.cos(t)];
  // the sense (+1 / -1) to turn round centre c, starting at p, so that you set off along direction d
  const sense = (c, p, d) => { const t = rot([p[0] - c[0], p[1] - c[1]], Math.PI / 2); return t[0] * d[0] + t[1] * d[1] > 0 ? 1 : -1; };
  const pts = [];
  const line = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(L / 0.5)); for (let k = pts.length ? 1 : 0; k <= n; k++) pts.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); };
  const arc = (c, from, to, sg) => {
    const v0 = [from[0] - c[0], from[1] - c[1]], v1 = [to[0] - c[0], to[1] - c[1]], rad = Math.hypot(...v0);
    let ang = Math.atan2(v1[1], v1[0]) - Math.atan2(v0[1], v0[0]);
    ang = ((ang * sg) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);   // how far to turn in sense sg
    const n = Math.max(2, Math.round((ang * rad) / 0.5));
    for (let k = 1; k <= n; k++) { const v = rot(v0, (sg * ang * k) / n); pts.push([c[0] + v[0], c[1] + v[1]]); }
  };
  const tp = (F) => [F[0] + ((C[0] - F[0]) * f) / (f + r), F[1] + ((C[1] - F[1]) * f) / (f + r)];   // where a fillet meets the circle
  const T1 = tp(F1), T2 = tp(F2);
  line([A.x, A.z], P0);
  const s1 = sense(F1, P0, u);
  arc(F1, P0, T1, s1);
  arc(C, T1, T2, -s1);
  arc(F2, T2, P0, s1);
  line(P0, [A.x, A.z]);
  pts._c = C;
  return pts;
}
function bezier(p0, p1, p2, p3) {
  // sample by approximate arc length: dense first, then resample every SAMPLE m
  const raw = [];
  for (let k = 0; k <= 200; k++) {
    const u = k / 200, a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, d = u ** 3;
    raw.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
  }
  const cum = [0];
  for (let k = 1; k < raw.length; k++) cum.push(cum[k - 1] + Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]));
  const L = cum[cum.length - 1], n = Math.max(2, Math.round(L / SAMPLE)), out = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const s = (L * k) / n;
    while (j < raw.length - 2 && cum[j + 1] < s) j++;
    const f = (s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
    out.push([raw[j][0] + (raw[j + 1][0] - raw[j][0]) * f, raw[j][1] + (raw[j + 1][1] - raw[j][1]) * f]);
  }
  return out;
}

export function buildNet() {
  NET.nodes.length = 0; NET.edges.length = 0; NET.gridNode = []; NET.bins.clear();
  if (NEWMAP) { NET.sections = []; buildWorldNet(); binRoads(); NET.built = true; return; }   // the new city (world-net.js)
  NET.sections = sectionDefs();
  const dropN = new Set(), dropE = new Set();
  const ek = (i, j, i2, j2) => (i < i2 || (i === i2 && j < j2) ? `${i},${j}-${i2},${j2}` : `${i2},${j2}-${i},${j}`);
  const splitE = new Map();   // grid road -> [fraction from the lower junction, name, section]
  for (const S of NET.sections) {
    for (const [i, j] of S.drop || []) dropN.add(i + "," + j);
    for (const [i, j, i2, j2] of S.dropEdges || []) dropE.add(ek(i, j, i2, j2));
    for (const [i, j, i2, j2, f, name] of S.split || []) splitE.set(ek(i, j, i2, j2), [i < i2 || (i === i2 && j < j2) ? f : 1 - f, name, S]);
  }
  const splitNodes = new Map();
  // the grid
  for (let i = 0; i <= N; i++) {
    NET.gridNode.push([]);
    for (let j = 0; j <= N; j++) NET.gridNode[i].push(dropN.has(i + "," + j) ? null : addNode(roadPos[i], roadPos[j], i, j));
  }
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const a = NET.gridNode[i][j];
    if (!a) continue;
    for (const [i2, j2] of [[i + 1, j], [i, j + 1]]) {
      if (i2 > N || j2 > N) continue;
      const b = NET.gridNode[i2][j2];
      if (!b || dropE.has(ek(i, j, i2, j2))) continue;
      const sp = splitE.get(ek(i, j, i2, j2));
      if (sp) {
        // a grid road with a junction part way along it (a section's road comes in there): two grid roads
        const [f, name, S] = sp, m = addNode(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f);
        m.split = true;
        splitNodes.set(S.id + ":" + name, m);
        addEdge(a, m, [[a.x, a.z], [m.x, m.z]], "grid");
        addEdge(m, b, [[m.x, m.z], [b.x, b.z]], "grid");
        continue;
      }
      addEdge(a, b, [[a.x, a.z], [b.x, b.z]], "grid");
    }
  }
  // sections
  for (const S of NET.sections) {
    const named = {};
    for (const k in S.nodes || {}) { named[k] = addNode(S.nodes[k][0], S.nodes[k][1]); named[k].y = S.nodes[k][2] || 0; }
    for (const [, , , , , name] of S.split || []) named[name] = splitNodes.get(S.id + ":" + name);
    const nodeOf = (r) => (typeof r === "string" ? named[r] : NET.gridNode[r[0]][r[1]]);
    S.edges = [];
    for (const R of S.roads) {
      if (R.bulb) {
        // a cul-de-sac: one road from node a out along u, round a turning circle and back to a. Out on one side of
        // the street, back on the other; a short swing right, then left round the island (kept on your left), and a
        // swing right back onto the street, all smooth so traffic and the player can drive it at a steady pace
        const A = nodeOf(R.a), e = addEdge(A, A, bulbPts(A, norm(...R.u), R.bulb.stem, R.bulb.r, R.bulb.f), "curve");
        e.loop = { x: e._c[0], z: e._c[1], r: R.bulb.r };
        delete e._c;
        e.oneway = 1;
        S.edges.push(e.id);
        continue;
      }
      const A = nodeOf(R.a), B = nodeOf(R.b);
      const t0 = norm(...R.t0), t1 = norm(...R.t1);
      const pts = bezier([A.x, A.z], [A.x + t0[0] * R.k0, A.z + t0[1] * R.k0], [B.x - t1[0] * R.k1, B.z - t1[1] * R.k1], [B.x, B.z]);
      S.edges.push(addEdge(A, B, pts, "curve").id);
    }
    for (const id of S.edges) if (S.noTraffic) NET.edges[id].noTraffic = true;
  }
  // stage 27.3 hills: the height grid of each hill section (terrain.js), its roads cut and filled into it
  clearHills(); setRoadWidth(ROAD);
  for (const S of NET.sections) if (S.hill) buildHill(S, sectionRect(S), S.edges.map((id) => NET.edges[id]), (id) => NET.nodes[id].y || 0);
  binRoads();
  NET.built = true;
}
// spatial bins of road samples (for nearest-road lookups)
function binRoads() {
  for (const e of NET.edges) {
    const n = Math.max(1, Math.ceil(e.len / SAMPLE));
    for (let k = 0; k <= n; k++) {
      const s = (e.len * k) / n, p = pointAt(e, s);
      const key = binKey(Math.floor(p.x / BIN), Math.floor(p.z / BIN));
      let b = NET.bins.get(key);
      if (!b) NET.bins.set(key, (b = new Set()));
      b.add(e.id);
    }
  }
}
const binKey = (bx, bz) => (bx + 500) * 2000 + (bz + 500);

// ---- queries ----
const _p = { x: 0, z: 0, tx: 0, tz: 1 };
// point and unit tangent at distance s from end a (0) toward end b
export function pointAt(e, s, out = { x: 0, z: 0, tx: 0, tz: 1 }) {
  const P = e.pts, C = e.cum;
  s = Math.max(0, Math.min(e.len, s));
  let k = 0;
  if (P.length > 2) { let lo = 0, hi = C.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (C[m] <= s) lo = m; else hi = m; } k = lo; }
  const seg = C[k + 1] - C[k], f = seg > 1e-9 ? (s - C[k]) / seg : 0;
  const dx = P[k + 1][0] - P[k][0], dz = P[k + 1][1] - P[k][1], l = Math.hypot(dx, dz) || 1;
  out.x = P[k][0] + dx * f; out.z = P[k][1] + dz * f; out.tx = dx / l; out.tz = dz / l;
  return out;
}
// point on edge e travelling dir (+1 a->b, -1 b->a) at distance s from the start, lat metres to the driver's right
export function lanePoint(e, dir, s, lat, out = { x: 0, z: 0, h: 0 }) {
  pointAt(e, dir > 0 ? s : e.len - s, _p);
  const tx = _p.tx * dir, tz = _p.tz * dir;
  out.h = Math.atan2(tx, tz);
  out.x = _p.x - tz * lat; out.z = _p.z + tx * lat;   // right of heading h is (-cos h, sin h) = (-tz, tx)
  return out;
}
// the unit direction you leave node `end` along edge e (end 0 = a, 1 = b)
export function armDir(e, end) {
  const P = e.pts;
  if (end === 0) { const [x, z] = norm(P[1][0] - P[0][0], P[1][1] - P[0][1]); return [x, z]; }
  const L = P.length - 1, [x, z] = norm(P[L - 1][0] - P[L][0], P[L - 1][1] - P[L][1]);
  return [x, z];
}
export const otherEnd = (e, nodeId) => (e.a === nodeId ? e.b : e.a);
// the node you reach driving edge e in direction dir, and the ways out of a node ({ e, dir } you'd drive each in)
export const endNode = (e, dir) => NET.nodes[dir > 0 ? e.b : e.a];
export const startNode = (e, dir) => NET.nodes[dir > 0 ? e.a : e.b];
export const waysOut = (n) => n.arms.map((m) => ({ e: m.e, dir: m.end === 0 ? 1 : -1 })).filter((w) => !NET.edges[w.e].oneway || w.dir === NET.edges[w.e].oneway);
// the ways into a node ({ e, dir } driven to arrive there), one-way roads only their way
export const waysIn = (n) => n.arms.map((m) => ({ e: m.e, dir: m.end === 1 ? 1 : -1 })).filter((w) => !NET.edges[w.e].oneway || w.dir === NET.edges[w.e].oneway);
// unit travel direction when leaving the start / arriving at the end of edge e driven in dir
export function leaveDir(e, dir) { return armDir(e, dir > 0 ? 0 : 1); }
export function arriveDir(e, dir) { const [x, z] = armDir(e, dir > 0 ? 1 : 0); return [-x, -z]; }
// nearest point on any road: { e, s (from end a), x, z, d }
export function nearestRoad(x, z, maxD = 60, skip = null) {
  let best = null;
  const r = Math.ceil(maxD / BIN), bx = Math.floor(x / BIN), bz = Math.floor(z / BIN), seen = new Set();
  for (let ring = 0; ring <= r; ring++) {
    for (let ix = bx - ring; ix <= bx + ring; ix++) for (let iz = bz - ring; iz <= bz + ring; iz++) {
      if (Math.max(Math.abs(ix - bx), Math.abs(iz - bz)) !== ring) continue;
      const b = NET.bins.get(binKey(ix, iz));
      if (!b) continue;
      for (const id of b) {
        if (seen.has(id) || (skip && skip(id))) continue;
        seen.add(id);
        const q = closestOnEdge(NET.edges[id], x, z);
        if (!best || q.d < best.d) best = q;
      }
    }
    if (best && best.d < (ring) * BIN) break;   // nothing in a further ring can be closer
  }
  return best && best.d <= maxD ? best : null;
}
export function closestOnEdge(e, x, z) {
  const P = e.pts;
  let best = { e: e.id, s: 0, x: P[0][0], z: P[0][1], d: Infinity };
  for (let k = 0; k < P.length - 1; k++) {
    const ax = P[k][0], az = P[k][1], dx = P[k + 1][0] - ax, dz = P[k + 1][1] - az, l2 = dx * dx + dz * dz;
    const f = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const px = ax + dx * f, pz = az + dz * f, d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { e: e.id, s: e.cum[k] + Math.sqrt(l2) * f, x: px, z: pz, d };
  }
  return best;
}
// distance from (x, z) to the nearest curved road (section roads); Infinity when none is near
export function curveDist(x, z, maxD = 40) {
  const q = nearestRoad(x, z, maxD, (id) => NET.edges[id].kind !== "curve");
  return q ? q.d : Infinity;
}
// is the grid road between junctions (i, j) and (i2, j2) still there?
export function gridOpen(i, j, i2, j2) {
  if (i2 < 0 || j2 < 0 || i2 > N || j2 > N) return false;
  const a = NET.gridNode[i] && NET.gridNode[i][j], b = NET.gridNode[i2] && NET.gridNode[i2][j2];
  if (!a || !b) return false;
  return a.arms.some((m) => {
    const e = NET.edges[m.e];
    if (e.kind !== "grid") return false;
    const o = NET.nodes[otherEnd(e, a.id)];
    if (o.id === b.id) return true;
    // through a junction a section put part way along the road
    return !!o.split && o.arms.some((m2) => { const e2 = NET.edges[m2.e]; return e2.kind === "grid" && e2 !== e && otherEnd(e2, o.id) === b.id; });
  });
}
// does a road come into grid junction (i, j) from direction (dx, dz) (a grid road, or a curve leaving that way)?
export function approachAt(i, j, dx, dz) {
  const n = gridNodeAt(i, j);
  if (!n) return false;
  return n.arms.some((m) => { const [x, z] = armDir(NET.edges[m.e], m.end); return x * dx + z * dz > 0.7; });
}
export const gridNodeAt = (i, j) => (NET.gridNode[i] && NET.gridNode[i][j]) || null;
// the section that owns block (bi, bj), if any
export function sectionOfBlock(bi, bj) {
  for (const S of NET.sections) if (S.blocks.some(([a, b]) => a === bi && b === bj)) return S;
  return null;
}
// true inside the ground a section took over from the grid: its blocks plus the grid road strips between them that
// it dropped (the outer roads of the section stay). pad grows the area.
export function inSection(x, z, pad = 0) {
  for (const S of NET.sections) {
    const r = sectionRect(S);
    if (x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad) return S;
  }
  return null;
}
// a section's taken-over ground: from the inner curb of its outer roads (blocks are a rectangle of blocks)
export function sectionRect(S) {
  if (S._r) return S._r;
  let i0 = 1e9, i1 = -1e9, j0 = 1e9, j1 = -1e9;
  for (const [bi, bj] of S.blocks) { i0 = Math.min(i0, bi); i1 = Math.max(i1, bi); j0 = Math.min(j0, bj); j1 = Math.max(j1, bj); }
  S._r = { x0: roadPos[i0] + ROAD / 2, x1: roadPos[i1 + 1] - ROAD / 2, z0: roadPos[j0] + ROAD / 2, z1: roadPos[j1 + 1] - ROAD / 2 };
  return S._r;
}
// on a road surface (any road), with a margin
export function onRoad(x, z, pad = 0) {
  const q = nearestRoad(x, z, ROAD / 2 + pad + 1);
  return !!q && q.d < ROAD / 2 + pad;
}
// can't build here: on a section road (plus margin) or inside a dropped grid strip... (buildings, props, trees)
export function keepClear(x, z, pad = 2) {
  if (!inSection(x, z, 0.5)) return false;
  return curveDist(x, z, ROAD / 2 + pad + 1) < ROAD / 2 + pad;
}

// ---- routes (GPS, police): shortest drive along the roads ----
const TURN = 14, UTURN = 45;
function heapPush(h, c, s) { h.push([c, s]); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } }
function heapPop(h) {
  const top = h[0], last = h.pop();
  if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } }
  return top;
}
// turning from arriving along edge ein (into node) to leaving along eout: cost by angle
export function turnCost(nodeId, ein, eout) {
  if (ein < 0) return 0;
  if (ein === eout) return UTURN;
  const n = NET.nodes[nodeId], E1 = NET.edges[ein], E2 = NET.edges[eout];
  const [ix, iz] = armDir(E1, E1.a === n.id ? 0 : 1), [ox, oz] = armDir(E2, E2.a === n.id ? 0 : 1);
  const straight = -(ix * ox + iz * oz);   // arriving direction is -arm of the incoming edge
  return straight > 0.85 ? 0 : straight < -0.6 ? UTURN : TURN;
}
// shortest route between two points near roads: { pts: [[x, z]...], cost, edges: [[edgeId, dir]...] } or null.
// hx, hz: the way a car faces (setting off backwards costs a U-turn)
export function routeBetween(px, pz, tx, tz, hx = null, hz = null, shortest = false) {
  // A remote pin still needs directions to the closest road. Keep the common
  // small search for other callers and expand only on a GPS miss.
  const snap = (x,z) => nearestRoad(x,z,80) || (shortest && nearestRoad(x,z,1600));
  const S = snap(px,pz), T = snap(tx,tz);
  if (!S || !T) return null;
  const nE = NET.edges.length, dist = new Float64Array(nE * 2).fill(Infinity), prev = new Int32Array(nE * 2).fill(-1);
  // state = edge * 2 + (0: travelling a->b, arriving at b; 1: b->a, arriving at a); cost counted to the far node
  const h = [];
  const Es = NET.edges[S.e];
  for (const dir of [0, 1]) {
    let c = S.d + (dir === 0 ? Es.len - S.s : S.s);
    if (!shortest && hx !== null) { const p = pointAt(Es, S.s); const sg = dir === 0 ? 1 : -1; if ((p.tx * hx + p.tz * hz) * sg < -0.5) c += UTURN; }
    const st = S.e * 2 + dir;
    if (Es.oneway && (dir === 0 ? 1 : -1) !== Es.oneway) continue;
    if (c < dist[st]) { dist[st] = c; heapPush(h, c, st); }
  }
  while (h.length) {
    const [c, st] = heapPop(h);
    if (c > dist[st]) continue;
    const e = NET.edges[st >> 1], at = (st & 1) === 0 ? e.b : e.a;
    for (const m of NET.nodes[at].arms) {
      const E = NET.edges[m.e], ns = m.e * 2 + (m.end === 0 ? 0 : 1);
      if (E.oneway && (m.end === 0 ? 1 : -1) !== E.oneway) continue;
      const nc = c + E.len + (shortest ? 0 : turnCost(at, e.id, m.e));
      if (nc < dist[ns]) { dist[ns] = nc; prev[ns] = st; heapPush(h, nc, ns); }
    }
  }
  // into the target edge from either end
  const Et = NET.edges[T.e];
  let best = Infinity, bestSt = -1, bestDir = 0;
  for (const dir of [0, 1]) {   // dir 0: drive along a->b and stop at T.s
    const st = T.e * 2 + dir;
    // cost to reach the start node of this traversal = dist of a state arriving there; approximated by dist[st] - len
    const c = dist[st] - Et.len + (dir === 0 ? T.s : Et.len - T.s) + T.d;
    if (prev[st] >= 0 && c < best) { best = c; bestSt = st; bestDir = dir; }
  }
  let direct = null;
  if (S.e === T.e && (!Et.oneway || (T.s - S.s) * Et.oneway >= 0)) { const c = S.d + Math.abs(S.s - T.s) + T.d; if (c <= best) { best = c; direct = true; } }
  const pts = [[px, pz], [S.x, S.z]];
  const edges = [];
  if (direct) {
    pushAlong(pts, Et, S.s, T.s);
    edges.push([T.e, T.s >= S.s ? 1 : -1]);
  } else if (bestSt >= 0) {
    const chain = [];
    for (let st = prev[bestSt]; st >= 0; st = prev[st]) chain.push(st);
    chain.reverse();
    // first edge: from S.s to its far end
    const first = chain[0];
    pushAlong(pts, Es, S.s, (first & 1) === 0 ? Es.len : 0);
    edges.push([first >> 1, (first & 1) === 0 ? 1 : -1]);
    for (const st of chain.slice(1)) { const E = NET.edges[st >> 1]; pushAlong(pts, E, (st & 1) === 0 ? 0 : E.len, (st & 1) === 0 ? E.len : 0); edges.push([st >> 1, (st & 1) === 0 ? 1 : -1]); }
    pushAlong(pts, Et, bestDir === 0 ? 0 : Et.len, T.s);
    edges.push([T.e, bestDir === 0 ? 1 : -1]);
  } else return null;
  pts.push([T.x, T.z], [tx, tz]);
  return { pts, cost: best, edges };
}
function pushAlong(pts, e, s0, s1) {
  const P = e.pts, C = e.cum;
  const add = (x, z) => { const l = pts[pts.length - 1]; if (!l || Math.hypot(l[0] - x, l[1] - z) > 0.05) pts.push([x, z]); };
  let p = pointAt(e, s0); add(p.x, p.z);
  if (s1 >= s0) { for (let k = 0; k < P.length; k++) if (C[k] > s0 && C[k] < s1) add(P[k][0], P[k][1]); }
  else { for (let k = P.length - 1; k >= 0; k--) if (C[k] < s0 && C[k] > s1) add(P[k][0], P[k][1]); }
  p = pointAt(e, s1); add(p.x, p.z);
}
// distance (along roads) from every node to node `to`: Float64Array by node id (police pick the next junction by it)
export function distancesTo(toId) {
  const d = new Float64Array(NET.nodes.length).fill(Infinity), h = [];
  d[toId] = 0; heapPush(h, 0, toId);
  while (h.length) {
    const [c, n] = heapPop(h);
    if (c > d[n]) continue;
    for (const m of NET.nodes[n].arms) { const E = NET.edges[m.e], o = otherEnd(E, n), nc = c + E.len; if (nc < d[o]) { d[o] = nc; heapPush(h, nc, o); } }
  }
  return d;
}
export function nearestNode(x, z) {
  let best = null, bd = Infinity;
  for (const n of NET.nodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } }
  return best;
}
export { HALF, BLOCK, CELL };
