// B39: conflict zones for AI traffic. Lanes (a road's lane between its two stop lines) and junction moves (the curve
// from one lane into the next) are fixed paths, so where two of them cross or touch is known in advance: a crossing
// road a short way past a junction, two roads meeting at a shallow angle (one's stop line sits on the other's first
// metres), a turn whose curve clips a lane, two turns into the same lane. buildZones() finds every such place once;
// each frame a driver that will reach one claims it, and a driver whose way crosses a claimed or occupied zone waits
// short of it. Claims last one frame and are refreshed by whoever still needs them, so nothing is left held.
//  - first to claim goes; a driver held back for 3 s asks for the zone, and drivers that can still stop gently give
//    way to it (no endless stream from one side)
//  - a driver only claims a zone it can get all the way through (nothing stopped just past it): it never stops
//    inside one; waiting for a junction it stops short of any zone on its lane end
//  - cars already in a zone always count (a spawned or rejoined car included), whether or not they claimed it
// Cost: a few zone checks per car per frame (zones are listed per path, cars indexed per path once a frame).
import { NET, endNode, lanePoint, startNode, waysIn, waysOut } from "./road-net.js";

const THR = 2.5;      // centre lines closer than this: two bodies side by side touch (car-car 1.9-2.0, bus-bus 2.56 at worst)
const STEP = 0.75;    // sample spacing along each path, m
const MARGIN = 0.4;   // lengthwise room kept to a zone, m
export const CZ = { built: false, lanes: [], moves: [], zones: 0, frame: 0, now: -1, stats: { yields: 0, ms: 0, lazyMs: 0 } };

const laneKey = (e, dir) => e * 2 + (dir > 0 ? 1 : 0);
export const laneOf = (e, dir) => CZ.lanes[laneKey(e, dir)] || null;
export const moveOf = (e, dir, ne, ndir) => { const L = CZ.lanes[laneKey(e, dir)]; return (L && L.mv.get(laneKey(ne, ndir))) || null; };

// the curve of a junction move, exactly as 07-traffic.js drives it (startTurn / evalT): a quadratic from the end of
// lane (e, dir) to the start of lane (ne, ndir), its control point where the two lane lines meet (straight on: half way)
const _lp = { x: 0, z: 0, h: 0 };
export function turnCurve(e, dir, ne, ndir, trimAt, LANE, out) {
  const E = NET.edges[e], NE = NET.edges[ne], A = startNode(E, dir), B = endNode(E, dir);
  const s0 = trimAt(A), len = Math.max(0.5, E.len - s0 - trimAt(B));
  lanePoint(E, dir, s0 + len, LANE, _lp);
  const p0x = _lp.x, p0z = _lp.z, ax = Math.sin(_lp.h), az = Math.cos(_lp.h);
  lanePoint(NE, ndir, trimAt(B), LANE, _lp);
  const p2x = _lp.x, p2z = _lp.z, lx = Math.sin(_lp.h), lz = Math.cos(_lp.h), den = ax * lz - az * lx;
  const dx = p2x - p0x, dz = p2z - p0z, u = Math.abs(den) > 0.15 ? (dx * lz - dz * lx) / den : -1;
  let p1x, p1z;
  if (u > 0 && u < 40) { p1x = p0x + ax * u; p1z = p0z + az * u; } else { p1x = (p0x + p2x) / 2; p1z = (p0z + p2z) / 2; }
  const chord = Math.hypot(dx, dz), poly = Math.hypot(p1x - p0x, p1z - p0z) + Math.hypot(p2x - p1x, p2z - p1z);
  out.p0x = p0x; out.p0z = p0z; out.p1x = p1x; out.p1z = p1z; out.p2x = p2x; out.p2z = p2z;
  out.len = Math.max(0.5, (2 * chord + poly) / 3);
  return out;
}

// every path (cheap: its ends, length and box); its samples and zones are worked out the first time a car needs them,
// so starting the game doesn't pay for the whole map
export function buildZones(trimAt, LANE) {
  const t0 = performance.now();
  CZ.lanes = []; CZ.moves = []; CZ.zones = 0; CZ.LANE = LANE; CZ.pairs = new Set();
  const paths = [];
  const drivable = (E) => E && E.len && E.cls !== "walk";
  for (const E of NET.edges) {
    if (!drivable(E)) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of E.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const pad = LANE + 0.5;
    for (const dir of [1, -1]) {
      if (E.oneway && dir !== E.oneway) continue;
      const s0 = trimAt(startNode(E, dir)), len = Math.max(0.5, E.len - s0 - trimAt(endNode(E, dir)));
      const P = { kind: 0, e: E.id, dir, s0, len, zones: [], mv: new Map(), id: paths.length, xs: null,
        x0: x0 - pad, x1: x1 + pad, z0: z0 - pad, z1: z1 + pad };
      CZ.lanes[laneKey(E.id, dir)] = P; paths.push(P);
    }
  }
  for (const node of NET.nodes) {
    const ins = waysIn(node), outs = waysOut(node);
    for (const wi of ins) {
      const L = CZ.lanes[laneKey(wi.e, wi.dir)];
      if (!L) continue;
      const others = outs.filter((w) => w.e !== wi.e && CZ.lanes[laneKey(w.e, w.dir)]);
      for (const wo of others.length ? others : outs.filter((w) => CZ.lanes[laneKey(w.e, w.dir)])) {
        const cv = turnCurve(wi.e, wi.dir, wo.e, wo.dir, trimAt, LANE, {});
        const M = { kind: 1, e: wi.e, dir: wi.dir, ne: wo.e, ndir: wo.dir, node: node.id, len: cv.len, zones: [], id: paths.length,
          from: L, to: CZ.lanes[laneKey(wo.e, wo.dir)], cv, xs: null,
          x0: Math.min(cv.p0x, cv.p1x, cv.p2x), x1: Math.max(cv.p0x, cv.p1x, cv.p2x), z0: Math.min(cv.p0z, cv.p1z, cv.p2z), z1: Math.max(cv.p0z, cv.p1z, cv.p2z) };
        L.mv.set(laneKey(wo.e, wo.dir), M); CZ.moves.push(M); paths.push(M);
      }
    }
  }
  CZ.paths = paths; CZ.built = true; CZ.stats.ms = performance.now() - t0;
}
const CH = 8;   // samples per chunk (each chunk has a box, to skip far-apart stretches quickly)
function sample(P) {
  const n = Math.max(2, Math.ceil(P.len / STEP) + 1);
  P.xs = new Float32Array(n); P.zs = new Float32Array(n); P.ss = new Float32Array(n);
  if (P.kind === 0) {
    const E = NET.edges[P.e];
    for (let i = 0; i < n; i++) { const s = (P.len * i) / (n - 1); lanePoint(E, P.dir, P.s0 + s, CZ.LANE, _lp); P.xs[i] = _lp.x; P.zs[i] = _lp.z; P.ss[i] = s; }
  } else {
    const cv = P.cv;
    for (let i = 0; i < n; i++) {   // evalT: u = s / len on the quadratic
      const u = i / (n - 1), a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
      P.xs[i] = a * cv.p0x + b * cv.p1x + c * cv.p2x; P.zs[i] = a * cv.p0z + b * cv.p1z + c * cv.p2z; P.ss[i] = P.len * u;
    }
  }
  const nc = Math.ceil(n / CH);
  P.cb = new Float32Array(nc * 4);
  for (let c = 0; c < nc; c++) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = c * CH; i < Math.min(n, c * CH + CH); i++) { x0 = Math.min(x0, P.xs[i]); x1 = Math.max(x1, P.xs[i]); z0 = Math.min(z0, P.zs[i]); z1 = Math.max(z1, P.zs[i]); }
    P.cb[c * 4] = x0; P.cb[c * 4 + 1] = x1; P.cb[c * 4 + 2] = z0; P.cb[c * 4 + 3] = z1;
  }
}
// pairs that never count: the same road (its two lanes), a lane and a move that starts or ends on it, two moves out
// of the same lane (they part ways: the car ahead is followed as on the lane)
function skip(P, Q) {
  if (P.kind === 0 && Q.kind === 0) return P.e === Q.e;
  if (P.kind === 1 && Q.kind === 1) return P.from === Q.from;
  const L = P.kind === 0 ? P : Q, M = P.kind === 0 ? Q : P;
  return M.from === L || M.to === L;
}
// a path's zones: every other path coming closer than THR, the close samples grouped into runs along P (a gap over 2
// samples starts a new zone); each pair is done once and its zones go on both paths
const _pairs = [];
export function ensureZones(P) {
  if (P.done) { if (P.dirty) { P.zones.sort((u, v) => u.a1 - v.a1); P.dirty = false; } return; }
  const t0 = performance.now();
  P.done = true;
  if (!P.xs) sample(P);
  for (const Q of CZ.paths) {
    if (Q === P || Q.x0 > P.x1 + THR || Q.x1 < P.x0 - THR || Q.z0 > P.z1 + THR || Q.z1 < P.z0 - THR) continue;
    const pk = Math.min(P.id, Q.id) * 100000 + Math.max(P.id, Q.id);
    if (CZ.pairs.has(pk) || skip(P, Q)) continue;
    CZ.pairs.add(pk);
    if (!Q.xs) sample(Q);
    _pairs.length = 0;
    const nP = P.cb.length / 4, nQ = Q.cb.length / 4;
    for (let a = 0; a < nP; a++) {
      const ax0 = P.cb[a * 4] - THR, ax1 = P.cb[a * 4 + 1] + THR, az0 = P.cb[a * 4 + 2] - THR, az1 = P.cb[a * 4 + 3] + THR;
      for (let b = 0; b < nQ; b++) {
        if (Q.cb[b * 4] > ax1 || Q.cb[b * 4 + 1] < ax0 || Q.cb[b * 4 + 2] > az1 || Q.cb[b * 4 + 3] < az0) continue;
        for (let i = a * CH; i < Math.min(P.xs.length, a * CH + CH); i++)
          for (let j = b * CH; j < Math.min(Q.xs.length, b * CH + CH); j++) {
            const dx = Q.xs[j] - P.xs[i], dz = Q.zs[j] - P.zs[i];
            if (dx * dx + dz * dz < THR * THR) _pairs.push(i, j);
          }
      }
    }
    if (!_pairs.length) continue;
    const idx = [];
    for (let k = 0; k < _pairs.length; k += 2) idx.push([_pairs[k], _pairs[k + 1]]);
    idx.sort((u, v) => u[0] - v[0] || u[1] - v[1]);
    let run = null;
    const flush = () => {
      if (!run) return;
      const c = { t: [-9, -9], h: [null, null], r: [-9, -9] };
      P.zones.push({ a1: P.ss[run.i0], a2: P.ss[run.i1], q: Q, b1: Q.ss[run.j0], b2: Q.ss[run.j1], c, k: 0 });
      Q.zones.push({ a1: Q.ss[run.j0], a2: Q.ss[run.j1], q: P, b1: P.ss[run.i0], b2: P.ss[run.i1], c, k: 1 });
      Q.dirty = true; CZ.zones++;
    };
    for (const [i, j] of idx) {
      if (run && i - run.i1 <= 2) { run.i1 = i; run.j0 = Math.min(run.j0, j); run.j1 = Math.max(run.j1, j); }
      else { flush(); run = { i0: i, i1: i, j0: j, j1: j }; }
    }
    flush();
  }
  P.zones.sort((u, v) => u.a1 - v.a1); P.dirty = false;
  CZ.stats.lazyMs += performance.now() - t0;
}

// the path a car drives now, the ones before it (its tail may still be on them) and the ones it knows it will drive
export function curPath(t) { return t.seg === 0 ? laneOf(t.e, t.dir) : moveOf(t.e, t.dir, t.ne, t.ndir); }
// called when a car moves from one path onto the next on its own (not when it's put somewhere)
export function stepPath(t, prev) {
  if (!prev) { t.czP1 = t.czP2 = null; return; }
  t.czP2 = t.czP1; t.czL2 = (t.czL1 || 0) + prev.len;
  t.czP1 = prev; t.czL1 = prev.len;
}

// once a frame: which cars are on (or still partly on) which path, and where along it
export function indexCars(traffic) {
  const F = ++CZ.frame;
  for (const t of traffic) {
    if (t.mode !== "ai") continue;
    const P = curPath(t);
    if (!P) continue;
    push(P, t, t.s, F);
    if (t.czP1) push(t.czP1, t, t.czL1 + t.s, F);
    if (t.czP2) push(t.czP2, t, t.czL2 + t.s, F);
  }
}
function push(P, t, s, F) { if (P.atF !== F) { P.atF = F; if (P.at) P.at.length = 0; else P.at = []; } P.at.push(t, s); }
const carsOn = (P) => (P.atF === CZ.frame ? P.at : null);
const ext = (t) => t.type.half + t.type.rad * 0.5;   // lengthwise: the end circles' centres plus a little of their radius

// someone other than t is on Q within [b1, b2] (its body, not just its centre), or just ahead of it heading in
function occupied(Q, b1, b2, t) {
  const a = carsOn(Q);
  if (!a) return null;
  for (let k = 0; k < a.length; k += 2) {
    const o = a[k], s = a[k + 1];
    if (o === t) continue;
    const e = ext(o);
    if (s + e + MARGIN > b1 && s - e - MARGIN < b2) return o;
  }
  return null;
}

// the zones on t's way: returns a stop point (in t.s terms) to hold short of, or Infinity. stopLine: where t would
// stop anyway (lights, a full junction, a stopped car ahead); setback: how far before its lane end t stops for a junction
export function yieldZones(t, dt, stopLine, setback) {
  const cur = CZ.built ? curPath(t) : null;
  if (!cur) return Infinity;
  const v = t.speed, e = ext(t), F = CZ.frame;
  const horizon = 4 + v * 0.6 + (v * v) / 6;   // claim this far ahead: room for a gentle stop
  const route = _route; let n = 0;
  if (t.czP2) { route[n++] = t.czP2; route[n++] = -t.czL2; }
  if (t.czP1) { route[n++] = t.czP1; route[n++] = -t.czL1; }
  route[n++] = cur; route[n++] = 0;
  let off = cur.len;
  if (t.seg === 0) { const M = moveOf(t.e, t.dir, t.ne, t.ndir); if (M) { route[n++] = M; route[n++] = off; off += M.len; if (M.to) { route[n++] = M.to; route[n++] = off; } } }
  else if (cur.to) { route[n++] = cur.to; route[n++] = off; }
  const pathEnd = stopLine - t.s;   // t stops here anyway (centre, relative to where it is)
  // the zones ahead in order, and the first one t can't enter
  let m = 0, block = -1, why = 0;
  for (let r = 0; r < n && block < 0; r += 2) {
    const P = route[r], o0 = route[r + 1];
    if (!P.done || P.dirty) ensureZones(P);
    for (const z of P.zones) {
      if (m >= _zs.length - 1) break;
      const dIn = o0 + z.a1 - t.s - e - MARGIN, dOut = o0 + z.a2 - t.s + e + MARGIN;   // front reaches it / rear clears it
      if (dOut < 0) continue;
      if (dIn > horizon) break;   // sorted by a1
      if (onRoute(z.q, route, n)) continue;   // both sides are t's own way (it drives through both)
      const c = z.c, ko = 1 - z.k;
      const inside = dIn < -0.2;
      _zs[m] = z; _zi[m] = dIn; _zo[m] = dOut; _zp[m] = P; m++;
      if (inside) continue;   // already in it: carry on through (stopping now only leaves it blocked)
      if (pathEnd <= dIn) { m--; continue; }   // t stops before it anyway: doesn't need it yet
      const other = (c.t[ko] >= F - 1 && c.h[ko] !== t && c.h[ko].mode === "ai" ? c.h[ko] : null) || occupied(z.q, z.b1, z.b2, t);
      const clears = pathEnd >= dOut && !stoppedAhead(t, route, n, dOut + e);
      const asked = c.r[ko] >= F - 1 && v > 1 && (v * v) / 7 < dIn;   // the other side has waited; t can stop gently
      if (other || !clears || asked) {
        block = m - 1; why = other ? 1 : 0;
        if (other) { t.czWaitT = (t.czWaitT || 0) + dt; if (t.czWaitT > 3) c.r[z.k] = F; }
        break;
      }
    }
  }
  if (block < 0) {   // all clear: claim them all
    for (let i = 0; i < m; i++) { const c = _zs[i].c; c.t[_zs[i].k] = F; c.h[_zs[i].k] = t; }
    t.czWaitT = 0;
    return Infinity;
  }
  if (!why) t.czWaitT = 0;
  // stop short of the blocked zone; one in the junction ahead while still on the lane: at the line if there's room to,
  // as for any junction; and short of any zone before that point that t would otherwise stand in
  let d = _zi[block];
  if (t.seg === 0 && _zp[block] !== cur && (v * v) / 8 < t.len - setback - t.s) d = Math.min(d, t.len - setback - t.s);
  for (let i = block - 1; i >= 0; i--) if (_zi[i] >= -0.2 && _zi[i] < d && _zo[i] > d) d = _zi[i];
  for (let i = 0; i < block; i++) if (_zi[i] < -0.2 || _zo[i] <= d) { const c = _zs[i].c; c.t[_zs[i].k] = F; c.h[_zs[i].k] = t; }
  CZ.stats.yields++;
  return t.s + Math.max(0, d);
}
const _zs = new Array(32), _zi = new Float64Array(32), _zo = new Float64Array(32), _zp = new Array(32);
const _route = new Array(16);
function onRoute(Q, route, n) { for (let r = 0; r < n; r += 2) if (route[r] === Q) return true; return false; }
// a stopped (or nearly) car on t's way ahead of it, before `until` (route distance from t's centre, its rear)
function stoppedAhead(t, route, n, until) {
  for (let r = 0; r < n; r += 2) {
    const P = route[r], o0 = route[r + 1], a = carsOn(P);
    if (!a) continue;
    for (let k = 0; k < a.length; k += 2) {
      const o = a[k];
      if (o === t || o.speed > 1.5) continue;
      const d = o0 + a[k + 1] - t.s;   // its centre, along t's way
      if (d > 0 && d - ext(o) - e2(t) < until) return true;
    }
  }
  return false;
}
const e2 = (t) => t.type.rad;
