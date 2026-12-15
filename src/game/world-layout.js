// Stage 27 (map redevelopment): turns the master layout (world-plan.js) into geometry: smooth road centre lines split
// at junctions (graph edges with a class and width), the ground height everywhere (hills, flat districts, the lake bed,
// the beach running into the sea, roads cut and filled to a gentle grade) and the building lots (parcels) along the
// roads, each turned to face its road. Pure and deterministic (no three.js, no randomness), so the 3D build, the
// maps, the checks and the top-down preview (scripts/plan-preview.mjs) all read the same city.
import * as PLAN from "./world-plan.js";

const STEP = 3;            // road sampling (m)
const MAXGRADE = 0.11;     // steepest road (rise over run)

// ---- small maths ----
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function hash2(x, z, k = 0) {    // 0..1, the same on every machine
  let h = (Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(z * 10) | 0, 19349663) ^ Math.imul(k + 1, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function inPoly(x, z, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  const t = L > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / L, 0, 1) : 0;
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
export function polyEdgeDist(x, z, P) {
  let d = Infinity;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const ax = P[j][0], az = P[j][1], bx = P[i][0], bz = P[i][1];
    // an edge whose box is already further away than the nearest edge so far can't be nearer (same result, faster)
    if (Math.min(ax, bx) - x >= d || x - Math.max(ax, bx) >= d || Math.min(az, bz) - z >= d || z - Math.max(az, bz) >= d) continue;
    d = Math.min(d, segDist(x, z, ax, az, bx, bz));
  }
  return d;
}
// centripetal Catmull-Rom through points, sampled about every STEP metres (the ends are kept exactly)
function spline(pts) {
  if (pts.length < 2) return pts.slice();
  const P = [pts[0].map((v, k) => 2 * v - pts[1][k]), ...pts, pts[pts.length - 1].map((v, k) => 2 * v - pts[pts.length - 2][k])];
  const out = [pts[0].slice()];
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
    const d = (a, b) => Math.max(1e-3, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / STEP));
    for (let s = 1; s <= n; s++) {
      const t = t1 + ((t2 - t1) * s) / n, pt = [];
      for (let k = 0; k < 2; k++) {
        const A1 = ((t1 - t) * p0[k] + (t - t0) * p1[k]) / (t1 - t0), A2 = ((t2 - t) * p1[k] + (t - t1) * p2[k]) / (t2 - t1), A3 = ((t3 - t) * p2[k] + (t - t2) * p3[k]) / (t3 - t2);
        const B1 = ((t2 - t) * A1 + (t - t0) * A2) / (t2 - t0), B2 = ((t3 - t) * A2 + (t - t1) * A3) / (t3 - t1);
        pt.push(((t2 - t) * B1 + (t - t1) * B2) / (t2 - t1));
      }
      out.push(s === n ? p2.slice() : pt);
    }
  }
  return out;
}
const lengthOf = (pts) => pts.reduce((L, p, i) => (i ? L + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

// ---- natural ground (no roads): hills, the flat districts, the lake bowl, the shore ----
// the nearest channel (stage 28) to (x, z): its distance from the centre line (chanHit.d), or null if none within r
const chanHit = { d: 0, C: null };
export function channelAt(x, z, plan = PLAN, r = 60) {
  let best = Infinity, bc = null;
  for (const C of plan.CHANNELS || []) {
    const P = C.pts;
    for (let k = 1; k < P.length; k++) {
      const ax = P[k - 1][0], az = P[k - 1][1], bx = P[k][0], bz = P[k][1];
      if (Math.min(ax, bx) - r > x || Math.max(ax, bx) + r < x || Math.min(az, bz) - r > z || Math.max(az, bz) + r < z) continue;
      const d = segDist(x, z, ax, az, bx, bz);
      if (d < best) { best = d; bc = C; }
    }
  }
  if (!bc || best > r) return null;
  chanHit.d = best; chanHit.C = bc;
  return chanHit;
}
export function makeGround(plan = PLAN) {
  const { HILLS, FLAT, LAND, LAKES, SEA_Y, SHORE } = plan;
  const WET = SEA_Y - 0.1;   // the ground at a water's edge: just under the surface
  const hills = HILLS.map((H) => ({ ...H, c: Math.cos(H.rot || 0), s: Math.sin(H.rot || 0) }));
  return function ground(x, z) {
    let h = 0;
    for (const H of hills) {
      const dx = x - H.cx, dz = z - H.cz, u = (dx * H.c + dz * H.s) / H.rx, v = (-dx * H.s + dz * H.c) / H.rz;
      const r = Math.sqrt(u * u + v * v);
      if (r < 1) h += H.h * (r <= H.p ? 1 : 0.5 + 0.5 * Math.cos(Math.PI * (r - H.p) / (1 - H.p)));
    }
    let flat = 0;
    for (const F of FLAT) {
      const ox = Math.max(F.x0 - x, 0, x - F.x1), oz = Math.max(F.z0 - z, 0, z - F.z1);
      flat = Math.max(flat, 1 - sstep(0, 40, Math.hypot(ox, oz)));
    }
    h *= 1 - flat;
    // the shore: the land ends at the coast; the beach slopes into the sea, quays drop straight
    const inLand = inPoly(x, z, LAND), dc = polyEdgeDist(x, z, LAND);
    if (!inLand) return channelBed(x, z, SEA_Y - 1.5 - Math.min(dc * 0.15, 6));
    let shoreK = 1, beachy = false;
    for (const S of SHORE) if (S.kind === "beach" && segDist(x, z, S.from[0], S.from[1], S.to[0], S.to[1]) < 80) beachy = true;
    if (beachy) h = Math.min(h, SEA_Y + 0.3 + dc * 0.06);   // sand: about 3 m rise over the 45 m beach
    else if (dc < 12) shoreK = sstep(0, 12, dc);
    h = h * shoreK + (1 - shoreK) * Math.min(h, 0.5);
    for (const L of LAKES) {
      // stage 28: the lake's water is the sea's level; the bed shelves from the edge to about 4.5 m deep
      if (inPoly(x, z, L.poly)) {
        const di = L.island ? polyEdgeDist(x, z, L.island) : Infinity;
        if (L.island && inPoly(x, z, L.island)) { if (di < 7) h = WET + (h - WET) * sstep(0, 7, di); }   // the island's beach
        else return channelBed(x, z, WET - Math.min(polyEdgeDist(x, z, L.poly) * 0.3, Math.min(di * 0.3, 4.5)));
        continue;
      }
      const de = polyEdgeDist(x, z, L.poly);
      if (de < 10) h = WET + (h - WET) * sstep(0, 10, de);   // the bank: up out of the water over 10 m
    }
    return channelBed(x, z, h);
  };
  // the channel: a bed C.depth under the water in the middle, shelving to the edge (half width), then the bank
  // climbing back to the ground over C.bank m. Only ever lowers the ground.
  function channelBed(x, z, h) {
    const c = channelAt(x, z, plan, 40);
    if (!c) return h;
    const C = c.C, half = C.w / 2;
    if (c.d < half) return Math.min(h, WET - Math.min((half - c.d) * 0.6, C.depth - 0.1));
    if (c.d < half + C.bank) return Math.min(h, WET + (h - WET) * sstep(0, C.bank, c.d - half));
    return h;
  }
}

// ---- roads: resolve the plan into a graph (junction nodes, edges with sampled centre lines and a height profile) ----
export function buildRoads(plan = PLAN, ground = makeGround(plan)) {
  const { NODES, ROADS, ROAD_CLASS } = plan;
  const nodes = new Map();       // name -> { id, x, z, y, edges: [] }
  const node = (name) => {
    if (!nodes.has(name)) { const [x, z] = NODES[name]; nodes.set(name, { id: name, x, z, y: 0, edges: [] }); }
    return nodes.get(name);
  };
  const edges = [];
  ROADS.forEach((R, ri) => {
    const pts = R.pts.slice();
    if (R.join) pts.push(R.join);
    const xy = pts.map((p) => (typeof p === "string" ? NODES[p] : p));
    const line = spline(xy);
    // split at every named junction along it
    let start = 0, startName = typeof pts[0] === "string" ? pts[0] : null;
    let k = 0;
    const cut = [];
    for (let i = 0; i < pts.length; i++) {
      // find the sample index of control point i
      const [px, pz] = xy[i];
      while (k < line.length && Math.hypot(line[k][0] - px, line[k][1] - pz) > 1e-6) k++;
      cut.push(k);
    }
    for (let i = 1; i < pts.length; i++) {
      if (typeof pts[i] !== "string" && i < pts.length - 1) continue;
      const seg = line.slice(start, cut[i] + 1);
      const endName = typeof pts[i] === "string" ? pts[i] : null;
      const C = ROAD_CLASS[R.cls];
      const e = { id: edges.length, road: ri, name: R.name, cls: R.cls, w: C.w, walk: C.walk, lanes: C.lanes, noCars: !!R.noCars, pts: seg, len: lengthOf(seg), a: startName, b: endName };
      if (i === pts.length - 1 && R.end === "bulb") e.bulb = 9;
      // Downtown's grid streets are the old 12 m streets between the 34 m blocks: a wider road (an avenue) narrows
      // to that along a grid line, so the blocks' edges stay off it (the diagonal boulevard keeps its width)
      const isD = (n) => n && /^D\d\d$/.test(n);
      if (plan.DOWNTOWN && isD(startName) && isD(endName) && e.w > plan.DOWNTOWN.street) {
        const [ax, az] = seg[0], [bx, bz] = seg[seg.length - 1];
        if (Math.abs(ax - bx) < 0.5 || Math.abs(az - bz) < 0.5) { e.w = plan.DOWNTOWN.street; e.lanes = 1; }
      }
      edges.push(e);
      if (startName) node(startName).edges.push(e.id);
      if (endName) node(endName).edges.push(e.id);
      start = cut[i]; startName = endName;
    }
  });
  // junction heights: the natural ground at the junction
  for (const n of nodes.values()) n.y = Math.max(0, ground(n.x, n.z));
  // ... then eased until every road between two junctions can stay under the grade (a summit junction comes down a
  // little, a foot-of-hill one comes up; the ground is cut and filled to the road later)
  for (let it = 0; it < 200; it++) {
    let worst = 0;
    for (const e of edges) {
      if (!e.a || !e.b) continue;
      const A = nodes.get(e.a), B = nodes.get(e.b), ex = Math.abs(A.y - B.y) - 0.85 * MAXGRADE * e.len;
      if (ex <= 0) continue;
      worst = Math.max(worst, ex);
      const up = A.y > B.y ? A : B, dn = up === A ? B : A;
      up.y -= ex * 0.5; dn.y += ex * 0.5;
    }
    if (worst < 0.01) break;
  }
  // each edge's height profile: ground along it, smoothed, pinned to its junctions, then held to MAXGRADE
  for (const e of edges) {
    const n = e.pts.length, s = [0];
    for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][1] - e.pts[i - 1][1]));
    let y = e.pts.map(([x, z]) => Math.max(0, ground(x, z)));
    const W = 7;   // smooth over about 40 m
    for (let pass = 0; pass < 3; pass++) y = y.map((_, i) => { let a = 0, c = 0; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) { a += y[j]; c++; } return a / c; });
    const ya = e.a ? nodes.get(e.a).y : y[0], yb = e.b ? nodes.get(e.b).y : y[n - 1];
    // blend the pinned ends in over 30 m
    y = y.map((v, i) => { const ka = 1 - sstep(0, 30, s[i]), kb = 1 - sstep(0, 30, e.len - s[i]); return v * (1 - Math.max(ka, kb)) + ya * ka * (ka >= kb) + yb * kb * (kb > ka); });
    y[0] = ya; y[n - 1] = yb;
    for (let it = 0; it < 4; it++) {
      for (let i = 1; i < n; i++) y[i] = clamp(y[i], y[i - 1] - MAXGRADE * (s[i] - s[i - 1]), y[i - 1] + MAXGRADE * (s[i] - s[i - 1]));
      y[n - 1] = yb;
      for (let i = n - 2; i >= 0; i--) y[i] = clamp(y[i], y[i + 1] - MAXGRADE * (s[i + 1] - s[i]), y[i + 1] + MAXGRADE * (s[i + 1] - s[i]));
      y[0] = ya;
    }
    const R = ROADS[e.road];
    if (R.bridge) bridgeProfile(e, s, y, ground, plan);
    if (R.tunnel) {   // through a hill: straight grade from end to end, the hill stays above (cover = ground - road)
      y = s.map((v) => ya + ((yb - ya) * v) / e.len);
      e.tunnel = R.tunnel;
      e.cover = Math.min(...s.map((v, i) => (v >= R.tunnel.from && v <= R.tunnel.to ? ground(e.pts[i][0], e.pts[i][1]) - y[i] : Infinity)));
    }
    e.s = s; e.y = y;
    e.maxGrade = Math.max(0, ...y.slice(1).map((v, i) => Math.abs(v - y[i]) / Math.max(1e-6, s[i + 1] - s[i])));
  }
  return { nodes: [...nodes.values()], edges };
}

// stage 28: a road over water. Where its centre line is over water the deck is held BRIDGE.CLEAR (walks:
// WALKCLEAR) over the sea level, plus the deck's thickness, and the road climbs to it and back at a gentle grade;
// e.bridge lists the spans [i0, i1] (sample indices, BMARGIN m onto each bank: the abutments stand there). The ground
// under a span is never levelled to the road (world-net.js), so the water stays under it.
const BMARGIN = 5;
function bridgeProfile(e, s, y, ground, plan) {
  const B = plan.BRIDGE, wetY = plan.SEA_Y + 0.3, n = s.length;
  const wet = e.pts.map(([x, z]) => ground(x, z) < wetY);
  if (!wet.some(Boolean)) return;
  // a path over the lake only needs room for a rowing-boat; one over the channel (the boats' way to the sea) the full CLEAR
  const overCut = e.pts.some(([x, z], i) => { if (!wet[i]) return false; const c = channelAt(x, z, plan, 40); return c && c.d < c.C.w / 2; });
  const top = plan.SEA_Y + (e.cls === "walk" && !overCut ? B.WALKCLEAR : B.CLEAR) + B.DECK, G = MAXGRADE * 0.75;
  const spans = [];
  for (let i = 0; i < n; i++) {
    if (!wet[i]) continue;
    let j = i; while (j + 1 < n && wet[j + 1]) j++;
    let i0 = i, i1 = j;
    while (i0 > 0 && s[i] - s[i0 - 1] <= BMARGIN) i0--;
    while (i1 < n - 1 && s[i1 + 1] - s[j] <= BMARGIN) i1++;
    if (spans.length && i0 <= spans[spans.length - 1][1] + 1) spans[spans.length - 1][1] = i1; else spans.push([i0, i1]);
    i = j;
  }
  for (let i = 0; i < n; i++) {
    let f = -Infinity;
    for (const [i0, i1] of spans) f = Math.max(f, top - G * (i < i0 ? s[i0] - s[i] : i > i1 ? s[i] - s[i1] : 0));
    if (f > y[i]) y[i] = f;
  }
  // a path that is a bridge from end to end (the island's): it steps down to the ground at each end
  if (e.cls === "walk") for (const k of [0, n - 1]) if (spans.some(([i0, i1]) => k >= i0 && k <= i1)) y[k] = Math.max(0, ground(e.pts[k][0], e.pts[k][1]));
  e.bridge = spans;
  e.deckTop = top;
}

// ---- a raster of what's taken (roads, water, sites, lots), for placing lots without overlaps ----
function makeOcc(plan) {
  const { x0, x1, z0, z1 } = plan.BOUNDS, C = 2;
  const W = Math.ceil((x1 - x0) / C), H = Math.ceil((z1 - z0) / C), a = new Uint8Array(W * H);
  const idx = (x, z) => { const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
  return {
    C, W, H, x0, z0, a,
    get: (x, z) => { const k = idx(x, z); return k < 0 ? 1 : a[k]; },
    set: (x, z, v) => { const k = idx(x, z); if (k >= 0) a[k] = v; },
    fillRect(cx, cz, w, d, ang, v) { forRect(cx, cz, w, d, ang, (x, z) => this.set(x, z, v), 1); },
    rectFree(cx, cz, w, d, ang) { let ok = true; forRect(cx, cz, w, d, ang, (x, z) => { if (ok && this.get(x, z)) ok = false; }, 1.5); return ok; },
  };
}
// two turned rectangles closer than m (separating axes): the raster above can let two lots touch at a corner, and
// two buildings wall to wall flicker (z-fighting), so every lot also keeps m clear of every lot already placed
function rectsNear(A, B, m) {
  for (const R of [A, B]) for (const a of [R.ang, R.ang + Math.PI / 2]) {
    const ux = Math.cos(a), uz = Math.sin(a);
    const ext = (Q) => (Math.abs(Math.cos(Q.ang) * ux + Math.sin(Q.ang) * uz) * Q.w + Math.abs(-Math.sin(Q.ang) * ux + Math.cos(Q.ang) * uz) * Q.d) / 2;
    if (Math.abs((B.x - A.x) * ux + (B.z - A.z) * uz) > ext(A) + ext(B) + m) return false;
  }
  return true;
}
const lotClear = (parcels, q, m = 1) => !parcels.some((p) => Math.abs(p.x - q.x) < 80 && Math.abs(p.z - q.z) < 80 && rectsNear(p, q, m));
function forRect(cx, cz, w, d, ang, fn, step) {
  const c = Math.cos(ang), s = Math.sin(ang);       // w along (c, s), d along (-s, c)
  for (let u = -w / 2; u <= w / 2 + 1e-6; u += Math.min(step, w / 2)) for (let v = -d / 2; v <= d / 2 + 1e-6; v += Math.min(step, d / 2)) fn(cx + u * c - v * s, cz + u * s + v * c);
}

// lot sizes by district kind: frontage w, depth d, gap between lots, setback from the sidewalk, height range,
// building kind, chance to leave a lot empty (gardens, yards); none = no lots (parks, beach, countryside handled apart)
const LOTS = {
  downtown: { w: [28, 34], d: [26, 32], gap: 2, back: 0.5, h: [40, 110], b: "tower" },
  midtown: { w: [18, 26], d: [16, 24], gap: 3, back: 1, h: [12, 34], b: "block" },
  apartments: { w: [20, 28], d: [14, 20], gap: 5, back: 3, h: [12, 26], b: "apartment" },
  entertainment: { w: [20, 32], d: [16, 26], gap: 4, back: 3, h: [8, 22], b: "venue" },
  waterfront: { w: [16, 24], d: [12, 18], gap: 6, back: 3, h: [6, 18], b: "shopfront" },
  suburb: { w: [11, 15], d: [10, 13], gap: 9, back: 6, h: [5, 8], b: "house", empty: 0.12 },
  luxury: { w: [18, 26], d: [14, 20], gap: 22, back: 9, h: [7, 11], b: "mansion", empty: 0.1 },
  industrial: { w: [28, 48], d: [22, 34], gap: 6, back: 4, h: [8, 15], b: "warehouse" },
  countryside: { w: [10, 16], d: [9, 12], gap: 140, back: 8, h: [4, 7], b: "barn", empty: 0.3 },
  coast: { w: [10, 14], d: [9, 12], gap: 70, back: 8, h: [4, 7], b: "house", empty: 0.3 },
};
const FILL = new Set(["midtown", "apartments", "entertainment", "waterfront", "industrial"]);
const TREES = { park: 0.5, luxury: 0.22, suburb: 0.16, countryside: 0.05, coast: 0.1, beach: 0.04, waterfront: 0.05, apartments: 0.06, midtown: 0.03, entertainment: 0.04 };
export function districtAt(x, z, plan = PLAN) {
  for (const D of plan.DISTRICTS) if (inPoly(x, z, D.poly)) return D;
  return null;
}

// ---- the whole layout ----
// the nearest spot to (x, z) where a w x d rectangle is free, on land, out of the water and nearly level
function freeSpot(plan, occ, ground, x, z, w, d, maxR = 90) {
  for (let r = 0; r <= maxR; r += 3) {
    const n = r ? Math.max(8, Math.round(r * 0.8)) : 1;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
      if (!occ.rectFree(cx, cz, w, d, 0)) continue;
      let lo = 1e9, hi = -1e9;
      for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) { const y = ground(cx + (u * w) / 2, cz + (v * d) / 2); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      if (lo < -0.3) continue;   // down on the beach slope
      if (hi - lo > 5) continue;   // the pad is levelled; more than this would leave a cliff
      return [Math.round(cx), Math.round(cz)];
    }
  }
  return null;
}

export function layoutWorld(plan = PLAN) {
  const ground = makeGround(plan);
  const { nodes, edges } = buildRoads(plan, ground);
  const occ = makeOcc(plan);
  // block: sea, lakes, sites and every road with its sidewalks
  for (let j = 0; j < occ.H; j++) for (let i = 0; i < occ.W; i++) {
    const x = occ.x0 + (i + 0.5) * occ.C, z = occ.z0 + (j + 0.5) * occ.C;
    if (!inPoly(x, z, plan.LAND) || polyEdgeDist(x, z, plan.LAND) < 6) occ.a[j * occ.W + i] = 1;
    else for (const L of plan.LAKES) if (inPoly(x, z, L.poly) || polyEdgeDist(x, z, L.poly) < 6) occ.a[j * occ.W + i] = 1;
    const c = channelAt(x, z, plan, 40);
    if (c && c.d < c.C.w / 2 + c.C.bank) occ.a[j * occ.W + i] = 1;
  }
  for (const e of edges) {
    const r = e.w / 2 + e.walk + 0.5;
    for (const [x, z] of e.pts) for (let dx = -r; dx <= r; dx += 1.5) for (let dz = -r; dz <= r; dz += 1.5) if (dx * dx + dz * dz <= r * r) occ.set(x + dx, z + dz, 1);
    if (e.bulb) {   // the turning circle (world-net.js / road-net.js bulbPts): a loop of radius bulb round a centre past the end
      const P = e.pts, [ex, ez] = P[P.length - 1], [qx, qz] = P[P.length - 2], ul = Math.hypot(ex - qx, ez - qz) || 1, ux = (ex - qx) / ul, uz = (ez - qz) / ul;
      const dC = 3 + Math.sqrt((e.bulb + 8) ** 2 - 64), x = ex + ux * dC, z = ez + uz * dC, R = e.bulb + e.w / 2 + e.walk + 1;
      for (let dx = -R; dx <= R; dx += 1.5) for (let dz = -R; dz <= R; dz += 1.5) if (dx * dx + dz * dz <= R * R) occ.set(x + dx, z + dz, 1);
      for (let f = 0; f <= dC; f += 1.5) for (let dx = -r; dx <= r; dx += 1.5) for (let dz = -r; dz <= r; dz += 1.5) if (dx * dx + dz * dz <= r * r) occ.set(ex + ux * f + dx, ez + uz * f + dz, 1);
    }
  }
  // roundabouts: the whole ring (9 m one-way carriageway round its centre) and a verge
  for (const RB of plan.ROUNDABOUTS || []) {
    const [x, z] = plan.NODES[RB.node], R = RB.r + 4.5 + 3;
    for (let dx = -R; dx <= R; dx += 1.5) for (let dz = -R; dz <= R; dz += 1.5) if (dx * dx + dz * dz <= R * R) occ.set(x + dx, z + dz, 1);
  }
  const sites = plan.SITES.map((S) => ({ ...S, y: Math.max(0, ground(S.x, S.z)), district: districtAt(S.x, S.z, plan)?.id || null }));
  for (const S of sites) occ.fillRect(S.x, S.z, S.w + 4, S.d + 4, 0, 1);
  // helicopter pads (stage 27 R3): the nearest free, level, dry spot to each planned one, kept clear of lots and trees
  const pad = (id, x, z, w, d) => {
    // best 6 m clear of roads (their levelling then leaves the pad flat), else just clear of them
    const s = freeSpot(plan, occ, ground, x, z, w + 12, d + 12, 30) || freeSpot(plan, occ, ground, x, z, w + 2, d + 2);
    if (!s) return;
    const S = { id, name: "", x: s[0], z: s[1], w, d, face: "s", heli: true, y: Math.max(0, ground(s[0], s[1])), district: districtAt(s[0], s[1], plan)?.id || null };
    sites.push(S); occ.fillRect(S.x, S.z, w + 2, d + 2, 0, 1);
  };
  if (plan.MAINPADS) pad("hp-main", plan.MAINPADS.x, plan.MAINPADS.z, 16, 30);
  for (const H of plan.HELIPORTS || []) if (!H.roof) pad(H.id, H.x, H.z, 30, 30);
  // lots: walk each road on both sides, putting a lot wherever it fits, facing the road
  const parcels = [];
  for (const e of edges) {
    if (e.cls === "hw" || e.cls === "dirt" || e.noCars) continue;
    for (const side of [1, -1]) {
      let s = 2 + hash2(e.id, side, 1) * 4, i = 0;
      while (s < e.len - 4) {
        while (i < e.s.length - 2 && e.s[i + 1] < s) i++;
        const t = (s - e.s[i]) / Math.max(1e-6, e.s[i + 1] - e.s[i]);
        const [ax, az] = e.pts[i], [bx, bz] = e.pts[i + 1];
        const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        let tx = bx - ax, tz = bz - az; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        const nx = -tz * side, nz = tx * side;                      // pointing away from the road on this side
        const D = districtAt(px + nx * 20, pz + nz * 20, plan), L = D && LOTS[D.kind];
        if (!L) { s += 6; continue; }
        const r1 = hash2(px, pz, 2), r2 = hash2(px, pz, 3), r3 = hash2(px, pz, 4);
        const w = L.w[0] + (L.w[1] - L.w[0]) * r1, d = L.d[0] + (L.d[1] - L.d[0]) * r2;
        const off = e.w / 2 + e.walk + L.back + d / 2 + 1;
        const cx = px + nx * off, cz = pz + nz * off, ang = Math.atan2(tz, tx);
        const D2 = districtAt(cx, cz, plan);
        if (D2 === D && occ.rectFree(cx, cz, w + L.gap * 0.5, d, ang) && lotClear(parcels, { x: cx, z: cz, w, d, ang })) {
          occ.fillRect(cx, cz, w + L.gap * 0.5, d + 2, ang, 2);
          if (!(L.empty && r3 < L.empty)) parcels.push({ x: cx, z: cz, w, d, ang, face: [-nx, -nz], kind: L.b, district: D.id, h: L.h[0] + (L.h[1] - L.h[0]) * hash2(cx, cz, 5), y: Math.max(0, ground(cx, cz)) });
          s += w + L.gap;
        } else s += 3;
      }
    }
  }
  // second rows: fill what's left inside the busy districts, each lot turned to the nearest road
  // road segments binned by their start (80 m cells): only those starting within 80 m count, and on equal distance
  // the first in road order wins, as when every road was walked in turn
  const NB = 80, segBins = new Map();
  { let idx = 0;
    for (const e of edges) {
      if (e.noCars) continue;
      for (let k = 1; k < e.pts.length; k++, idx++) {
        const [ax, az] = e.pts[k - 1], [bx, bz] = e.pts[k], key = Math.floor(ax / NB) * 4099 + Math.floor(az / NB);
        let a = segBins.get(key); if (!a) segBins.set(key, (a = [])); a.push([ax, az, bx, bz, idx]);
      }
    } }
  const near = (x, z) => {
    let best = Infinity, bi = Infinity, bt = null;
    const cx = Math.floor(x / NB), cz = Math.floor(z / NB);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const a = segBins.get(i * 4099 + j); if (!a) continue;
      for (const [ax, az, bx, bz, idx] of a) {
        if (Math.abs(ax - x) > 80 || Math.abs(az - z) > 80) continue;
        const d = segDist(x, z, ax, az, bx, bz);
        if (d < best || (d === best && idx < bi)) { best = d; bi = idx; bt = [bx - ax, bz - az]; }
      }
    }
    return bt && { d: best, ang: Math.atan2(bt[1], bt[0]) };
  };
  for (let z = plan.BOUNDS.z0 + 6; z < plan.BOUNDS.z1; z += 7) for (let x = plan.BOUNDS.x0 + 6; x < plan.BOUNDS.x1; x += 7) {
    if (occ.get(x, z)) continue;
    const D = districtAt(x, z, plan), L = D && LOTS[D.kind];
    if (!L || !FILL.has(D.kind)) continue;
    const r = near(x, z);
    if (!r || r.d > 70) continue;
    const r1 = hash2(x, z, 6), r2 = hash2(x, z, 7), ca = Math.cos(r.ang), sa = Math.sin(r.ang), g = Math.min(L.gap, 4);
    found: for (const k of [1, 0.75, 0.55]) {
      const w = (L.w[0] + (L.w[1] - L.w[0]) * r1) * k, d = (L.d[0] + (L.d[1] - L.d[0]) * r2) * k;
      if (w < 10) break;
      for (const [su, sv] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const u = su * (w / 2 + 1), v = sv * (d / 2 + 1);
        const cx = x + u * ca - v * sa, cz = z + u * sa + v * ca;
        if (districtAt(cx, cz, plan) !== D || !occ.rectFree(cx, cz, w + g, d + g, r.ang) || !lotClear(parcels, { x: cx, z: cz, w, d, ang: r.ang })) continue;
        occ.fillRect(cx, cz, w + g, d + g, r.ang, 2);
        parcels.push({ x: cx, z: cz, w, d, ang: r.ang, kind: L.b, district: D.id, back: true, h: L.h[0] + (L.h[1] - L.h[0]) * hash2(cx, cz, 5) * 0.8, y: Math.max(0, ground(cx, cz)) });
        break found;
      }
    }
  }
  // Downtown blocks: whole blocks keep the old tower designs; the ones Harbor Boulevard cuts become two triangles
  const blocks = [];
  if (plan.DOWNTOWN) {
    const { xs, zs, block, cut } = plan.DOWNTOWN, cutSet = new Set(cut.map(([i, j]) => i + "," + j));
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2, h = block / 2;
      if (sites.some((S) => Math.abs(S.x - cx) < h && Math.abs(S.z - cz) < h)) continue;
      const x0 = cx - h, x1 = cx + h, z0 = cz - h, z1 = cz + h;
      if (cutSet.has(i + "," + j)) {
        const k = 17;   // the boulevard (16 m + sidewalks) takes about 17 m off each leg along the diagonal
        blocks.push({ i, j, kind: "flatiron", poly: [[x0, z0], [x1 - k, z0], [x0, z1 - k]], h: 30 + 40 * hash2(cx, cz, 8) });
        blocks.push({ i, j, kind: "flatiron", poly: [[x1, z1], [x0 + k, z1], [x1, z0 + k]], h: 30 + 40 * hash2(cx, cz, 9) });
      } else blocks.push({ i, j, kind: "tower", poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], h: 40 + 70 * hash2(cx, cz, 8) });
    }
    // the frontage pass may have put lots inside the blocks: Downtown's blocks are whole designs, so drop those
    for (let k = parcels.length - 1; k >= 0; k--) if (parcels[k].district === "downtown") parcels.splice(k, 1);
  }
  // trees: a jittered 8 m scatter on free ground, thick in the park, thinner in the hills and gardens; palms by the sea
  const trees = [];
  for (let z = plan.BOUNDS.z0 + 4; z < plan.BOUNDS.z1; z += 8) for (let x = plan.BOUNDS.x0 + 4; x < plan.BOUNDS.x1; x += 8) {
    const tx = x + (hash2(x, z, 10) - 0.5) * 7, tz = z + (hash2(x, z, 11) - 0.5) * 7;
    if (occ.get(tx, tz) === 1) continue;
    // a 5 m clear ring round every site (its frontage, start zones and minigame spawns stand there)
    if (sites.some((S) => Math.abs(tx - S.x) < S.w / 2 + 5 && Math.abs(tz - S.z) < S.d / 2 + 5)) continue;
    const D = districtAt(tx, tz, plan); if (!D) continue;
    const p = TREES[D.kind] || 0;
    if (hash2(tx, tz, 12) < p) trees.push({ x: tx, z: tz, kind: D.kind === "beach" || D.kind === "waterfront" ? "palm" : D.kind === "countryside" ? "scrub" : "tree", s: 0.8 + 0.5 * hash2(tx, tz, 13) });
  }
  const roundabouts = (plan.ROUNDABOUTS || []).map((R) => ({ ...R, x: plan.NODES[R.node][0], z: plan.NODES[R.node][1] }));
  // stats (for the plan preview only) are worked out when first read: the game never reads them
  let stats = null;
  return { plan, ground, nodes, edges, sites, parcels, blocks, trees, roundabouts, occ, get stats() { return stats || (stats = layoutStats(plan, edges, parcels, sites, blocks)); } };
}

// ---- numbers for the preview and the checks ----
function layoutStats(plan, edges, parcels, sites, blocks) {
  const paved = edges.filter((e) => e.cls !== "dirt" && !e.noCars);
  const total = paved.reduce((a, e) => a + e.len, 0);
  const axis = (e) => { const [ax, az] = e.pts[0], [bx, bz] = e.pts[e.pts.length - 1]; const straight = Math.hypot(bx - ax, bz - az) > e.len * 0.995; return straight && (Math.abs(ax - bx) < 0.5 || Math.abs(az - bz) < 0.5); };
  const gridLen = paved.filter((e) => axis(e) && e.name === "").reduce((a, e) => a + e.len, 0);
  const dev = parcels.filter((p) => p.district !== "drycreek" && p.district !== "lantern");
  const area = (p) => p.w * p.d;
  const polyArea = (P) => Math.abs(P.reduce((a, [x, z], i) => { const [x2, z2] = P[(i + 1) % P.length]; return a + x * z2 - x2 * z; }, 0)) / 2;
  const siteArea = sites.filter((S) => !["drycreek", "lantern", "beach", "park"].includes(S.district) && S.district).reduce((a, S) => a + S.w * S.d, 0);
  const gridSites = sites.filter((S) => S.district === "downtown").reduce((a, S) => a + S.w * S.d, 0);
  const sq = blocks.filter((b) => b.kind === "tower"), tri = blocks.filter((b) => b.kind !== "tower");
  const devArea = dev.reduce((a, p) => a + area(p), 0) + siteArea + blocks.reduce((a, b) => a + polyArea(b.poly), 0);
  const gridArea = gridSites + sq.reduce((a, b) => a + polyArea(b.poly), 0);
  // where two roads cross with no junction (a bridge or a mistake)
  const crossings = [];
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
    const A = edges[i], B = edges[j];
    for (let a = 1; a < A.pts.length; a++) for (let b = 1; b < B.pts.length; b++) {
      const p = A.pts[a - 1], q = A.pts[a], r = B.pts[b - 1], s = B.pts[b];
      const d1 = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), d2 = (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]);
      const d3 = (s[0] - r[0]) * (p[1] - r[1]) - (s[1] - r[1]) * (p[0] - r[0]), d4 = (s[0] - r[0]) * (q[1] - r[1]) - (s[1] - r[1]) * (q[0] - r[0]);
      if (d1 * d2 < 0 && d3 * d4 < 0) {
        const shared = [A.a, A.b].some((n) => n && (n === B.a || n === B.b));
        if (!shared) crossings.push({ a: A.name || A.id, b: B.name || B.id, x: Math.round(q[0]), z: Math.round(q[1]) });
      }
    }
  }
  return {
    roadKm: +(total / 1000).toFixed(2), gridRoadShare: +(gridLen / total).toFixed(3), gridLotShare: +(gridArea / devArea).toFixed(3),
    parcels: parcels.length, blocks: blocks.length, tunnelCover: edges.filter((e) => e.tunnel).map((e) => +e.cover.toFixed(1)), maxGrade: +Math.max(...edges.map((e) => e.maxGrade)).toFixed(3), crossings,
    byKind: parcels.reduce((m, p) => ((m[p.kind] = (m[p.kind] || 0) + 1), m), {}),
  };
}
