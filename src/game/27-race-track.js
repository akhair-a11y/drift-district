// raceway layout (MAIN_PTS), shortcuts, terrain, river, tunnel, bridge, grandstands, pickups, minimap
import { layouts, dressCourse } from "./race-courses.js";
import { courseById } from "./race-lobby.js";
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { RACE, canvasTex, checkerTex, neonMat, rcMats, textSprite } from "./26-race-core.js";

// state owned by this file
export let TO, IMG, MAIN_PTS, START_AT, BRANCH_DEFS, RIVER, LAKE, KERB;
export let TRK, onTrackPos, inRange, pathY;

export function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const h = (a, b) => { let n = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  const u = xf * xf * (3 - 2 * xf), w = zf * zf * (3 - 2 * zf);
  const a = h(xi, zi) + (h(xi + 1, zi) - h(xi, zi)) * u, b = h(xi, zi + 1) + (h(xi + 1, zi + 1) - h(xi, zi + 1)) * u;
  return (a + (b - a) * w) * 2 - 1;
}
export function fbm(x, z) { let a = 0, amp = 1, f = 1; for (let o = 0; o < 5; o++) { a += vnoise(x * f, z * f) * amp; amp *= 0.5; f *= 2.03; } return a; }
export function riverDist(x, z) {
  let m = 1e9;
  for (let k = 0; k < RIVER.length - 1; k++) {
    const [ax, az] = RIVER[k], [bx, bz] = RIVER[k + 1], dx = bx - ax, dz = bz - az;
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    m = Math.min(m, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return Math.min(m, Math.max(0, Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r + 22));
}
// a path: centreline samples with tangents, elevation E and banking B (height = E + lat·B)
export function makePath(pts, closed, half) {
  const N = pts.length, P = { N, closed, half, bar: half + KERB + 0.35, px: new Float32Array(N), pz: new Float32Array(N), tx: new Float32Array(N), tz: new Float32Array(N),
    s: new Float32Array(N), E: new Float32Array(N), B: new Float32Array(N), gap: new Uint8Array(N), hash: new Map(), L: 0, sMain: null };
  for (let i = 0; i < N; i++) { P.px[i] = pts[i].x; P.pz[i] = pts[i].z; }
  for (let i = 0; i < N; i++) {
    if (i) P.s[i] = P.s[i - 1] + Math.hypot(P.px[i] - P.px[i - 1], P.pz[i] - P.pz[i - 1]);
    const a = closed ? (i - 1 + N) % N : Math.max(0, i - 1), b = closed ? (i + 1) % N : Math.min(N - 1, i + 1);
    const dx = P.px[b] - P.px[a], dz = P.pz[b] - P.pz[a], l = Math.hypot(dx, dz) || 1;
    P.tx[i] = dx / l; P.tz[i] = dz / l;
    const k = (Math.floor(P.px[i] / 30) + 500) * 2000 + (Math.floor(P.pz[i] / 30) + 500);
    let arr = P.hash.get(k); if (!arr) P.hash.set(k, (arr = [])); arr.push(i);
  }
  P.L = P.s[N - 1] + (closed ? Math.hypot(P.px[0] - P.px[N - 1], P.pz[0] - P.pz[N - 1]) : 0);
  return P;
}
// nearest centreline point on a path (local coords): index, signed lateral (+ = right vector), along-offset, distance
export function nearestOn(P, x, z, hint) {
  let best = -1, bd = 1e18;
  if (hint != null && hint >= 0 && hint < P.N) {
    for (let k = -40; k <= 40; k++) {
      const i = P.closed ? (hint + k + P.N) % P.N : hint + k;
      if (i < 0 || i >= P.N) continue;
      const dx = x - P.px[i], dz = z - P.pz[i], d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = i; }
    }
  }
  if (best < 0 || bd > 900) {
    const cx = Math.floor(x / 30), cz = Math.floor(z / 30);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const arr = P.hash.get((cx + a + 500) * 2000 + (cz + b + 500));
      if (arr) for (const i of arr) { const dx = x - P.px[i], dz = z - P.pz[i], d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
    }
    if (best < 0) for (let i = 0; i < P.N; i += 4) { const dx = x - P.px[i], dz = z - P.pz[i], d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
  }
  const i = best, rx = P.tz[i], rz = -P.tx[i];
  let lat = (x - P.px[i]) * rx + (z - P.pz[i]) * rz;
  const along = (x - P.px[i]) * P.tx[i] + (z - P.pz[i]) * P.tz[i], d = Math.sqrt(bd);
  // nowhere near abeam of that sample (a far-away bit of another road): it's not "inside" it
  if (Math.abs(along) > 8 && !(!P.closed && (i === 0 || i === P.N - 1))) lat = Math.sign(lat || 1) * Math.max(Math.abs(lat), d);
  return { i, lat, along, d, rx, rz, P };
}
let base;
function freshTrack(course) {
  return { course, built: false, paths: [], main: null, group: null, bridge: [0, 0], tunnel: [0, 0], cpIdx: [], bg: null, BGH: 900, lights: [], pickups: [], hAt: null, crowd: null };
}
// Keep the prewarmed original and at most one additional environment.
// Dispose only course-local resources, including instance buffers.
export function selectCourse(course) {
  if (course === TRK.course) { buildTrack(); return; }
  const layout = layouts[course];
  if (!layout && course !== base.TRK.course) throw new Error("Unknown track");
  if (TRK !== base.TRK) {
    const assets = new Set();
    scene.remove(TRK.group);
    TRK.group.traverse(obj => {
      if (obj.isInstancedMesh) obj.dispose();
      if (obj.geometry && !obj.isSprite) assets.add(obj.geometry);
      if (obj.material && obj.material !== rcMats.rim) {
        assets.add(obj.material);
        if (obj.material.map) assets.add(obj.material.map);
      }
    });
    for (const asset of assets) asset.dispose();
  }
  if (!layout) {
    TRK = base.TRK; RIVER = base.RIVER; LAKE = base.LAKE;
  } else {
    TRK = freshTrack(course);
    RIVER = layout.river;
    const [x,z,r] = layout.lake;
    LAKE = { x,z,r };
  }
  buildTrack();
}
export function buildTrack() {
  if (TRK.built) return;
  TRK.built = true;
  const t0 = performance.now();
  const layout = layouts[TRK.course];
  const urban = TRK.course === "exchange-1", coast = TRK.course === "breakwater-1";
  const G = new THREE.Group();
  G.position.set(TO.x, 0, TO.z);
  G.visible = false;
  scene.add(G);
  TRK.group = G;
  /* --- main loop: re-indexed so sample 0 is the start line --- */
  const curve = new THREE.CatmullRomCurve3((layout?.points || MAIN_PTS).map(([x, z]) => new THREE.Vector3(x, 0, z)), true, "centripetal");
  const N = Math.ceil(curve.getLength() / 3);
  let pts = curve.getSpacedPoints(N).slice(0, N);
  let si = 0, sd = 1e9;
  pts.forEach((p, i) => { const d = Math.hypot(p.x - (layout ? 0 : START_AT[0]), p.z - (layout ? 0 : START_AT[1])); if (d < sd) { sd = d; si = i; } });
  pts = pts.slice(si).concat(pts.slice(0, si));
  const M = makePath(pts, true, 9);
  TRK.main = M; TRK.paths = [M];
  M.rad = new Float32Array(M.N);
  for (let i = 0; i < M.N; i++) {
    const a = (i - 4 + M.N) % M.N, c = (i + 4) % M.N;
    const ax = M.px[a], az = M.pz[a], bx = M.px[i], bz = M.pz[i], cx = M.px[c], cz = M.pz[c];
    const ab = Math.hypot(bx - ax, bz - az), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(ax - cx, az - cz);
    const cr = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax));
    M.rad[i] = cr < 1e-6 ? 1e4 : (ab * bc * ca) / (2 * cr);
  }
  const nearMain = (x, z) => { let b = 0, bd = 1e9; for (let i = 0; i < M.N; i++) { const d = Math.hypot(M.px[i] - x, M.pz[i] - z); if (d < bd) { bd = d; b = i; } } return b; };
  // bridge and tunnel on the main loop
  let bmin = M.N, bmax = -1;
  for (let i = 0; i < M.N; i++) if (riverDist(M.px[i], M.pz[i]) < 34) { bmin = Math.min(bmin, i); bmax = Math.max(bmax, i); }
  TRK.bridge = bmax >= 0 ? [bmin - 4, bmax + 4] : [-1, -2];
  const tc = nearMain(...(layout?.tunnel || IMG(395, 432)));
  TRK.tunnel = coast ? [-2,-1] : [tc - 24, tc + 24];
  TRK.tunnelC = [M.px[tc], M.pz[tc]];
  // elevation: a big hill through the north sweepers, a dip into the hairpin, two sharp crests after the tunnel, an arched bridge
  // elevation: a crest on the main straight, a big drop down the diagonal, a rise up the infield, a dip through the sweeper, the bridge
  const bumps = layout ? layout.bumps.map(([fraction,h,w]) => [Math.round(fraction*N),h,w]) : [[nearMain(...IMG(700, 232)), 4, 22], [nearMain(...IMG(790, 380)), 6, 20], [nearMain(...IMG(500, 520)), 3, 12], [nearMain(...IMG(120, 560)), 3.5, 18]];
  if (bmax >= 0) bumps.push([Math.round((bmin + bmax) / 2), 2.5, 14]);
  for (let i = 0; i < M.N; i++) {
    let e = 0;
    for (const [c, h, w] of bumps) { let di = i - c; if (di > M.N / 2) di -= M.N; if (di < -M.N / 2) di += M.N; e += h * Math.exp(-(di * di) / (2 * w * w)); }
    M.E[i] = layout ? e * THREE.MathUtils.smoothstep(Math.min(i,N-i), 45, 125) : e;
  }
  // banking: corners lean in (inner side lower), smoothed
  const raw = new Float32Array(M.N);
  for (let i = 0; i < M.N; i++) {
    const a = (i - 6 + M.N) % M.N, b = (i + 6) % M.N;
    const turn = M.tx[a] * M.tz[b] - M.tz[a] * M.tx[b];
    raw[i] = THREE.MathUtils.clamp(turn * 0.16, -0.11, 0.11);
  }
  for (let i = 0; i < M.N; i++) { let s = 0; for (let k = -8; k <= 8; k++) s += raw[(i + k + M.N) % M.N]; M.B[i] = s / 17; }
  {   // flatter camber on the start straight, bridge and tunnel — faded in and out, never a step
    const flat = (i) => (i < 40 || i > M.N - 50 || inRange(i, TRK.bridge) || inRange(i, TRK.tunnel) ? 0.2 : 1);
    const mk = new Float32Array(M.N);
    for (let i = 0; i < M.N; i++) { let sm = 0; for (let k = -14; k <= 14; k++) sm += flat((i + k + M.N) % M.N); mk[i] = sm / 29; }
    for (let i = 0; i < M.N; i++) M.B[i] *= mk[i];
  }
  /* --- shortcuts --- */
  const branches = layout ? (layout.shortcut ? [layout.shortcut] : []) : BRANCH_DEFS;
  for (const [name, s0, via, s1, half, kind] of branches) {
    const iS = nearMain(...s0), iM = nearMain(...s1);
    const V3 = (x, z) => new THREE.Vector3(x, 0, z);
    const ctrl = [V3(M.px[(iS - 6 + M.N) % M.N], M.pz[(iS - 6 + M.N) % M.N]), V3(M.px[iS], M.pz[iS]), ...via.map(([x, z]) => V3(x, z)), V3(M.px[iM], M.pz[iM]), V3(M.px[(iM + 6) % M.N], M.pz[(iM + 6) % M.N])];
    const c = new THREE.CatmullRomCurve3(ctrl, false, "centripetal"), nb = Math.ceil(c.getLength() / 2), bp = c.getSpacedPoints(nb);
    let a = 0, b = nb, da = 1e9, db = 1e9;
    bp.forEach((p, k) => { const d1 = Math.hypot(p.x - M.px[iS], p.z - M.pz[iS]); if (d1 < da) { da = d1; a = k; } const d2 = Math.hypot(p.x - M.px[iM], p.z - M.pz[iM]); if (d2 < db) { db = d2; b = k; } });
    const P = makePath(bp.slice(a, b + 1), false, half);
    P.name = name; P.kind = kind; P.iS = iS; P.iM = iM;
    const s0m = M.s[iS], s1m = M.s[iM] + (iM < iS ? M.L : 0);
    P.sMain = new Float32Array(P.N);
    for (let k = 0; k < P.N; k++) { const f = P.s[k] / P.L; P.sMain[k] = s0m + (s1m - s0m) * f; P.E[k] = M.E[iS] + (M.E[iM] - M.E[iS]) * f; }
    if (kind === "dirt") {   // rolling dirt with kicker ramps
      for (let k = 0; k < P.N; k++) {
        const d = P.s[k], f = d / P.L, env = Math.sin(Math.PI * f);
        P.E[k] += env * 4 * Math.sin(d / 22) ** 2;
        for (const r0 of [0.3, 0.55, 0.78]) { const rs = r0 * P.L, u = d - rs; if (u > 0 && u < 10) P.E[k] += (u / 10) * 1.9; }
      }
      P.kicks = [0.3, 0.55, 0.78].map((r0) => { let a = -1, b2 = -1; for (let k = 0; k < P.N; k++) { const u = P.s[k] - r0 * P.L; if (u > -0.5 && u < 10.5) { if (a < 0) a = k; b2 = k; } } return [Math.max(0, a - 1), Math.min(P.N - 1, b2 + 1)]; });
    } else if (kind === "jump") {   // up to a lip, nothing over the river, land on a ramp down
      let g0 = -1, g1 = -1;
      for (let k = 0; k < P.N; k++) if (riverDist(P.px[k], P.pz[k]) < 24) { if (g0 < 0) g0 = k; g1 = k; }
      if (g0 > 0) {
        g0 -= 1; g1 += 2;
        for (let k = 0; k < P.N; k++) {
          if (k >= g0 && k <= g1) { P.gap[k] = 1; continue; }
          const before = (g0 - k) * 2, after = (k - g1) * 2;
          if (k < g0 && before < 90) P.E[k] += 5.5 * (1 - before / 90) ** 1.5 + (before < 16 ? (16 - before) * 0.11 : 0);
          if (k > g1 && after < 44) P.E[k] += 1.6 * (1 - after / 44);
        }
        P.lip = g0; P.land = g1;
      }
    }
    // where the shortcut still overlaps the main road it must BE the main road (same height and camber),
    // easing into its own profile only once the two have separated — no hidden bumps on either road
    for (let k = 0; k < P.N; k++) {
      const q = nearestOn(M, P.px[k], P.pz[k]);
      const o = Math.abs(q.lat) - (M.bar + P.bar);
      const w = o <= 0 ? 0 : o >= 28 ? 1 : (o / 28) * (o / 28) * (3 - 2 * (o / 28));
      if (w >= 1) continue;
      const gM = M.E[q.i] + q.lat * M.B[q.i];
      P.E[k] = gM + (P.E[k] - gM) * w;
      P.B[k] = M.B[q.i] + (P.B[k] - M.B[q.i]) * w;
    }
    TRK.paths.push(P);
  }
  // checkpoints (on the main loop, but never inside a section a shortcut skips)
  const skipped = (i) => TRK.paths.slice(1).some((P) => inRange(i, [P.iS, P.iM]));
  const finish = layout?.finish ? nearMain(...layout.finish) : 0;
  TRK.distance = finish ? M.s[finish] : M.L;
  // Space the gates around the bypasses, leaving room after each merge.
  const gates = urban ? [.10,.19,.265,.48,.58,.69,.80,.90] :
    !layout ? [.19,.24,.29,.46,.56,.67,.78,.89] : null;
  for (let k = 1; k <= RACE.sectors; k++) {
    const fraction = gates?.[k - 1] ?? k / (RACE.sectors + 1);
    let i = Math.round(fraction * (finish || M.N));
    while (skipped(i) && i < M.N - 1) i++;
    TRK.cpIdx.push(i);
  }
  TRK.cpIdx.push(finish);
  TRK.cpDist = TRK.cpIdx.map(i => i ? M.s[i] : M.L);
  const V = new THREE.Vector3();
  const at = (P, i, lat, y, out) => out.set(P.px[i] + P.tz[i] * lat, pathY(P, i, lat) + y, P.pz[i] - P.tx[i] * lat);
  // is a point (local) inside some other path's corridor?
  const insideOther = (P, x, z, pad = 0) => TRK.paths.some((Q) => {
    if (Q === P) return false;
    const q = nearestOn(Q, x, z);
    if (!Q.closed && (q.i === 0 && q.along < 0 || q.i === Q.N - 1 && q.along > 0)) return false;
    return Math.abs(q.lat) < Q.bar + pad && !Q.gap[q.i];
  });
  // ribbon along a path between lateral offsets a..b (heights follow the road); v runs along the length
  function ribbon(P, a, b, ya, yb, vScale, mat, from, to, colorFn) {
    const pos = [], uv = [], idx = [], col = [];
    const n = to - from;
    if (n < 1) return null;
    for (let k = 0; k <= n; k++) {
      const i = P.closed ? (from + k + P.N) % P.N : from + k;
      at(P, i, a, ya, V); pos.push(V.x, V.y, V.z);
      at(P, i, b, yb, V); pos.push(V.x, V.y, V.z);
      const v = P.s[i] / vScale + (P.closed && from + k >= P.N ? P.L / vScale : 0);
      uv.push(0, v, 1, v);
      if (colorFn) { const c = colorFn(i); col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
      if (k < n) { const q = k * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    if (colorFn) geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true;
    G.add(m);
    return m;
  }
  // the index ranges of a path where a predicate holds (for gaps, junction openings)
  const ranges = (P, ok) => {
    const out = []; let st = -1;
    const n = P.closed ? P.N + 1 : P.N;
    for (let k = 0; k < n; k++) { const i = k % P.N; if (ok(i)) { if (st < 0) st = k; } else if (st >= 0) { out.push([st, k - 1]); st = -1; } }
    if (st >= 0) out.push([st, n - 1]);
    return out;
  };
  /* --- surfaces and walls --- */
  const roadTex = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = "#3a3b40"; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2600; k++) { const c = 50 + Math.random() * 30; g.fillStyle = `rgba(${c},${c},${c + 4},0.55)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = "rgba(20,20,24,0.35)"; g.fillRect(w * 0.26, 0, w * 0.1, h); g.fillRect(w * 0.64, 0, w * 0.1, h);
    g.fillStyle = "#e8e8e2"; g.fillRect(6, 0, 7, h); g.fillRect(w - 13, 0, 7, h); g.fillRect(w / 2 - 3, 0, 6, h * 0.45);
  });
  roadTex.wrapT = THREE.RepeatWrapping;
  const dirtTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#7d6446"; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 3000; k++) { const c = Math.random(); g.fillStyle = c < 0.5 ? "rgba(60,44,28,0.5)" : "rgba(160,130,95,0.45)"; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 3, 2); }
    g.fillStyle = "rgba(40,30,20,0.35)"; g.fillRect(w * 0.25, 0, w * 0.12, h); g.fillRect(w * 0.63, 0, w * 0.12, h);
  });
  dirtTex.wrapT = THREE.RepeatWrapping;
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.82, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -1 });
  const dirtMat = new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
  const kerbTex = canvasTex(32, 64, (g) => { g.fillStyle = "#d62a2a"; g.fillRect(0, 0, 32, 32); g.fillStyle = "#f2f2f2"; g.fillRect(0, 32, 32, 32); });
  kerbTex.wrapT = THREE.RepeatWrapping;
  const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.6 });
  const runMat = new THREE.MeshStandardMaterial({ color: 0x5d5a52, roughness: 0.95 });
  const cA = new THREE.Color(0xd8d4cc), cB = new THREE.Color(0xc0262c), cT = new THREE.Color(0x8a8f98), cY = new THREE.Color(0xf2c12e), cK = new THREE.Color(0x222222);
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xb9c0c8, metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide });
  const kickMat = new THREE.MeshStandardMaterial({ map: (() => { const t = checkerTex(4, "#f2c12e", "#151515"); t.repeat.set(3, 1); return t; })(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -4 });
  for (const P of TRK.paths) if (P.kicks) for (const [a, b2] of P.kicks) ribbon(P, -P.half, P.half, 0.07, 0.07, 1.2, kickMat, a, b2);
  for (const P of TRK.paths) if (P.kind === "jump" && P.lip) {   // the river lip gets the same hazard paint + a warning board
    ribbon(P, -P.half, P.half, 0.07, 0.07, 1.2, kickMat, P.lip - 9, P.lip - 1);
    const sp = textSprite(["JUMP", "140+ km/h"], 9, 2.4, "#f2c12e");
    at(P, P.lip - 4, 0, 7.5, V); sp.position.copy(V); G.add(sp);
  }
  for (const P of TRK.paths) {
    const H = P.half, B = P.bar, dirt = P.kind === "dirt";
    const paint = dirt ? (i) => (Math.floor(P.s[i] / 6) % 2 ? cY : cK) : P === M ? (i) => (Math.floor(P.s[i] / 8) % 2 ? cA : cB) : (i) => (Math.floor(P.s[i] / 6) % 2 ? cY : cK);
    for (const [f, t] of ranges(P, (i) => !P.gap[i])) {
      ribbon(P, -H, H, 0.03 + (P === M ? 0 : 0.012), 0.03 + (P === M ? 0 : 0.012), 14, dirt ? dirtMat : roadMat, f, t);
      if (!dirt) { ribbon(P, H, H + KERB, 0.04, 0.09, 4, kerbMat, f, t); ribbon(P, -H - KERB, -H, 0.09, 0.04, 4, kerbMat, f, t); }
      ribbon(P, H + KERB, B, 0.05, 0.05, 10, dirt ? dirtMat : runMat, f, t);
      ribbon(P, -B, -H - KERB, 0.05, 0.05, 10, dirt ? dirtMat : runMat, f, t);
      // under an elevated road (the river-jump approach) the walls go all the way down
      const deep = P.kind === "jump" ? -9 : -3;
      for (const sgn of [1, -1]) {
        const b = B * sgn, o = (B + 0.55) * sgn;
        for (const [wf, wt] of ranges(P, (i) => !P.gap[i] && !insideOther(P, P.px[i] + P.tz[i] * b, P.pz[i] - P.tx[i] * b, 0.5)).filter(([a2, b2]) => a2 >= f && b2 <= t)) {
          const inner = ribbon(P, b, b, 0, 1.15, 8, wallMat, wf, wt, paint);
          const top = ribbon(P, b, o, 1.15, 1.15, 8, wallMat, wf, wt, () => cT);
          const outer = ribbon(P, o, o, 1.15, deep, 8, wallMat, wf, wt, () => cA);
          if (sgn < 0) for (const mm of [inner, top, outer]) if (mm) { mm.geometry.index.array.reverse(); mm.geometry.index.needsUpdate = true; mm.geometry.computeVertexNormals(); }
          if (inner) inner.castShadow = true;
          if (P === M) ribbon(P, b + 0.02 * sgn, b + 0.02 * sgn, 1.15, 1.5, 8, railMat, wf, wt);
        }
      }
    }
    if (P.kind === "jump" && P.lip) {   // the lip: hazard face down to the ground, and the landing ramp's front
      const hz = checkerTex(8, "#f2c12e", "#151515");
      for (const [i, back] of [[P.lip - 1, false], [P.land + 1, true]]) {
        const w = B * 2 + 1.1, h = P.E[i] + 9;
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: hz, side: THREE.DoubleSide, roughness: 0.6 }));
        at(P, i, 0, -h / 2 + 0.02, V); m.position.copy(V); m.rotation.y = Math.atan2(P.tx[i], P.tz[i]) + (back ? Math.PI : 0); G.add(m);
      }
    }
  }
  // shortcut entry signs
  for (const P of TRK.paths.slice(1)) {
    const sp = textSprite([P.name, P.kind === "paved" ? "shortcut · tight turns" : P.kind === "dirt" ? "shortcut · rough · jumps" : "shortcut · go fast or swim"], 10, 2.5, "#f2c12e");
    const i = Math.min(P.N - 1, 14); at(P, i, 0, 6.5, V); sp.position.copy(V); G.add(sp);
  }
  /* --- terrain: hills and mountains, cut to the road along every path, a river, a lake --- */
  const TS = 2600, TSEG = 250, tcx = 200, tcz = -135;
  const tg = new THREE.PlaneGeometry(TS, TS, TSEG, TSEG).rotateX(-Math.PI / 2);
  const tp = tg.attributes.position, tcol = new Float32Array(tp.count * 3), hgt = new Float32Array(tp.count);
  const grass1 = new THREE.Color(0x4c7a37), grass2 = new THREE.Color(0x6b8f45), dirtC = new THREE.Color(0x8b7a58),
    rock = new THREE.Color(0x77736c), snow = new THREE.Color(0xeef0f2), sand = new THREE.Color(0xc8b98c), tmpC = new THREE.Color();
  for (let k = 0; k < tp.count; k++) {
    const x = tp.getX(k) + tcx, z = tp.getZ(k) + tcz;
    const r = Math.hypot(x - tcx, z - tcz);
    let h = fbm(x * 0.0045, z * 0.0045) * 26 + fbm(x * 0.0013 + 7.3, z * 0.0013 - 2.1) * 55 + 12;
    h += THREE.MathUtils.smoothstep(r, 650, 1250) * (120 + fbm(x * 0.003, z * 0.003) * 90);
    if (urban) h = Math.max(0, h*.08);
    if (!coast) h += 55 * Math.exp(-((x - TRK.tunnelC[0]) ** 2 + (z - TRK.tunnelC[1]) ** 2) / (95 * 95));
    const rd = riverDist(x, z);
    if (rd < 70) h = THREE.MathUtils.lerp(-11, h, THREE.MathUtils.smoothstep(rd, 14, 70));
    if (coast) h = THREE.MathUtils.lerp(-14, h, THREE.MathUtils.smoothstep(z, -637, -555));
    let bestQ = null, bestD = 1e9;
    for (const P of TRK.paths) {
      const q = nearestOn(P, x, z);
      if (!P.closed && (q.i === 0 && q.along < -2 || q.i === P.N - 1 && q.along > 2)) continue;
      if (q.d < bestD) { bestD = q.d; bestQ = q; }
    }
    const q = bestQ, P = q.P, band = P.bar + 2;
    const tun = P === M && inRange(q.i, TRK.tunnel), bri = P === M && inRange(q.i, TRK.bridge), gap = !!P.gap[q.i];
    const lvl = P.E[q.i] - 0.15;
    if (gap) { if (q.d < band + 25) h = Math.min(h, THREE.MathUtils.lerp(-8, h, THREE.MathUtils.smoothstep(q.d, band, band + 25))); }
    else if (bri) { if (q.d < band + 3) h = Math.min(h, -2); }
    else if (q.d < band) h = P.kind === "jump" && P.E[q.i] > 1.5 ? Math.min(h, P.E[q.i] - 4) : lvl;
    else if (q.d < band + 40) h = THREE.MathUtils.lerp(lvl, Math.max(h, tun ? lvl : h), THREE.MathUtils.smoothstep(q.d, band, band + 40));
    // A terrain triangle can reach across a banked kerb even if its closest
    // vertex is outside the ribbon. Clear a full cell diagonal on both sides.
    if (q.d <= band + Math.SQRT2 * TS / TSEG) {
      h = Math.min(h, P.E[q.i] - Math.abs(P.B[q.i]) * P.bar - .8);
    }
    tp.setY(k, h); hgt[k] = h;
    const n2 = vnoise(x * 0.05, z * 0.05);
    if (h < -2.2) tmpC.copy(sand);
    else if (urban) tmpC.setHex(0x34384a);
    else if (h > 150 + n2 * 20) tmpC.copy(snow);
    else if (h > 75 + n2 * 15) tmpC.copy(rock);
    else if (q.d < band + 6) tmpC.copy(dirtC);
    else tmpC.copy(grass1).lerp(grass2, 0.5 + 0.5 * n2);
    tcol[k * 3] = tmpC.r; tcol[k * 3 + 1] = tmpC.g; tcol[k * 3 + 2] = tmpC.b;
  }
  tg.setAttribute("color", new THREE.BufferAttribute(tcol, 3));
  tg.computeVertexNormals();
  const nrm = tg.attributes.normal;
  for (let k = 0; k < tp.count; k++) if (nrm.getY(k) < 0.72 && hgt[k] > 2) { tcol[k * 3] = rock.r; tcol[k * 3 + 1] = rock.g; tcol[k * 3 + 2] = rock.b; }
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  terrain.position.set(tcx, 0, tcz); terrain.receiveShadow = true; G.add(terrain);
  const hAt = (x, z) => {
    const gx = ((x - tcx + TS / 2) / TS) * TSEG, gz = ((z - tcz + TS / 2) / TS) * TSEG;
    const ix = THREE.MathUtils.clamp(Math.floor(gx), 0, TSEG - 1), iz = THREE.MathUtils.clamp(Math.floor(gz), 0, TSEG - 1), fx = gx - ix, fz = gz - iz;
    const Hh = (a, b) => hgt[b * (TSEG + 1) + a];
    return (Hh(ix, iz) * (1 - fx) + Hh(ix + 1, iz) * fx) * (1 - fz) + (Hh(ix, iz + 1) * (1 - fx) + Hh(ix + 1, iz + 1) * fx) * fz;
  };
  TRK.hAt = hAt;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(TS, TS).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x2c6b86, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.88 }));
  water.position.set(tcx, -4.2, tcz); G.add(water);
  /* --- bridge --- */
  if (TRK.bridge[1] > TRK.bridge[0]) {
    const [b0, b1] = TRK.bridge, B = M.bar;
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.8 });
    ribbon(M, -B - 0.6, B + 0.6, -0.02, -0.02, 10, deckMat, b0, b1);
    ribbon(M, B + 0.6, -B - 0.6, -1.6, -1.6, 10, deckMat, b0, b1);
    ribbon(M, B + 0.6, B + 0.6, -0.02, -1.6, 10, deckMat, b0, b1);
    ribbon(M, -B - 0.6, -B - 0.6, -1.6, -0.02, 10, deckMat, b0, b1);
    const pierG = new THREE.BoxGeometry(2.2, 20, 2.2);
    for (let i = b0 + 3; i < b1 - 2; i += 7) for (const lat of [-7, 7]) { at(M, i, lat, -11.6, V); const p = new THREE.Mesh(pierG, deckMat); p.position.copy(V); p.castShadow = true; G.add(p); }
  }
  /* --- the river-jump approach stands on pillars --- */
  for (const P of TRK.paths) if (P.kind === "jump" && P.lip) {
    const pm = new THREE.MeshStandardMaterial({ color: 0x6e6a63, roughness: 0.85 });
    for (let k = 0; k < P.N; k += 6) {
      if (P.gap[k] || P.E[k] < 1.5) continue;
      for (const lat of [-P.half + 1, P.half - 1]) { const hh = P.E[k] + 9; at(P, k, lat, -hh / 2, V); const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, hh, 1.2), pm); p.position.copy(V); G.add(p); }
    }
  }
  /* --- tunnel --- */
  if (!coast) {
    const a0 = TRK.tunnel[0] - 4, a1 = TRK.tunnel[1] + 4, B = M.bar, tMat = new THREE.MeshStandardMaterial({ color: 0x55534f, roughness: 0.9, side: THREE.DoubleSide });
    ribbon(M, B + 0.6, B + 0.6, 0, 8.8, 10, tMat, a0, a1);
    ribbon(M, -B - 0.6, -B - 0.6, 0, 8.8, 10, tMat, a0, a1);
    const roof = ribbon(M, -B - 0.6, B + 0.6, 8.8, 8.8, 10, tMat, a0, a1); roof.castShadow = true;
    // grassy cover over the tube so the hill runs across it
    const coverMat = new THREE.MeshStandardMaterial({ color: 0x4f7c3a, roughness: 0.95 });
    ribbon(M, -B - 6, B + 6, 9.6, 9.6, 10, coverMat, a0 + 2, a1 - 2);
    ribbon(M, B + 6, B + 6, 9.6, 0, 10, coverMat, a0 + 2, a1 - 2);
    const lhs = ribbon(M, -B - 6, -B - 6, 9.6, 0, 10, coverMat, a0 + 2, a1 - 2);
    if (lhs) { lhs.geometry.index.array.reverse(); lhs.geometry.index.needsUpdate = true; lhs.geometry.computeVertexNormals(); }
    const lm = neonMat(0xffe7b0, 2.4);
    for (let i = a0; i <= a1; i += 3) { const j = (i + M.N) % M.N; at(M, j, 0, 8.7, V); const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 2.2), lm); l.position.copy(V); l.rotation.y = Math.atan2(M.tx[j], M.tz[j]); G.add(l); }
    const portalMat = new THREE.MeshStandardMaterial({ color: 0x6e6a63, roughness: 0.85 });
    for (const i of [(a0 + M.N) % M.N, (a1 + M.N) % M.N]) {
      const hd = Math.atan2(M.tx[i], M.tz[i]);
      for (const [lat, w, h, y] of [[B + 5.6, 10, 16, 8], [-B - 5.6, 10, 16, 8], [0, B * 2 + 1.4, 7, 12.3]]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(w, h, 2.4), portalMat);
        at(M, i, lat, y, V); p.position.copy(V); p.rotation.y = hd; p.castShadow = true; G.add(p);
      }
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(B * 2 + 1.2, 0.5, 2.5), new THREE.MeshStandardMaterial({ map: checkerTex(8, "#ffcc00", "#111111") }));
      at(M, i, 0, 9.1, V); stripe.position.copy(V); stripe.rotation.y = hd; G.add(stripe);
    }
  }
  /* --- trees & rocks --- */
  const nearAnyRoad = (x, z, pad) => TRK.paths.some((P) => { const q = nearestOn(P, x, z); return q.d < P.bar + pad && !(!P.closed && (q.i === 0 && q.along < -2 || q.i === P.N - 1 && q.along > 2)); });
  const trunkG = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 6).translate(0, 1.3, 0);
  const pineG = new THREE.ConeGeometry(1.9, 6.5, 7).translate(0, 5.4, 0);
  const bushG = new THREE.IcosahedronGeometry(2.3, 0).translate(0, 3.8, 0);
  const NT = urban ? 220 : 2600;
  const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 }), NT);
  const pines = new THREE.InstancedMesh(pineG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), NT);
  const bushes = new THREE.InstancedMesh(bushG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }), NT);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S3 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), P3 = new THREE.Vector3();
  let nt = 0, np = 0, nb = 0, tries = 0;
  const pineCols = [0x2f5a2c, 0x3a6a34, 0x24502a, 0x46703a], leafCols = [0x4f8a3a, 0x6a9a40, 0x7a8f3a, 0x3d7a3d, 0x9a8a3a];
  while (nt < NT && tries++ < NT * 8) {
    const x = tcx + (Math.random() - 0.5) * TS * 0.9, z = tcz + (Math.random() - 0.5) * TS * 0.9;
    const h = hAt(x, z);
    if (h < -2 || h > 110) continue;
    if (nearAnyRoad(x, z, 12)) continue;
    if (Math.hypot(x - tcx, z - tcz) > 900 && Math.random() < 0.6) continue;
    const sc = 0.8 + Math.random() * 0.8;
    Q.setFromAxisAngle(Y, Math.random() * 6.28); S3.set(sc, sc * (0.85 + Math.random() * 0.4), sc); P3.set(x, h - 0.2, z);
    M4.compose(P3, Q, S3);
    trunks.setMatrixAt(nt++, M4);
    if (Math.random() < 0.65) { pines.setMatrixAt(np, M4); pines.setColorAt(np++, tmpC.setHex(pineCols[(Math.random() * pineCols.length) | 0])); }
    else { bushes.setMatrixAt(nb, M4); bushes.setColorAt(nb++, tmpC.setHex(leafCols[(Math.random() * leafCols.length) | 0])); }
  }
  trunks.count = nt; pines.count = np; bushes.count = nb;
  for (const m of [trunks, pines, bushes]) { m.castShadow = true; m.receiveShadow = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; G.add(m); }
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.6, 0), new THREE.MeshStandardMaterial({ color: 0x86817a, roughness: 0.95, flatShading: true }), 500);
  let nr = 0;
  for (let k = 0; k < 3000 && nr < 500; k++) {
    const x = tcx + (Math.random() - 0.5) * TS * 0.8, z = tcz + (Math.random() - 0.5) * TS * 0.8, h = hAt(x, z);
    if (h < -3 || nearAnyRoad(x, z, 6)) continue;
    const sc = 0.5 + Math.random() * 2.2;
    Q.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, 0)); S3.set(sc, sc * 0.7, sc * 1.1); P3.set(x, h, z);
    M4.compose(P3, Q, S3); rocks.setMatrixAt(nr++, M4);
  }
  rocks.count = nr; rocks.castShadow = true; G.add(rocks);
  if (layout) dressCourse(TRK.course, G, TRK, (x,z,r) => !nearAnyRoad(x,z,r));
  /* --- start / finish: gantry, start lights, grandstands with a crowd --- */
  {
    const i0 = 0, hd = Math.atan2(M.tx[i0], M.tz[i0]), B = M.bar;
    const steel = new THREE.MeshStandardMaterial({ color: 0x2b2e36, metalness: 0.7, roughness: 0.4 });
    for (const lat of [-B - 1, B + 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.9, 9, 0.9), steel); at(M, i0, lat, 4.5, V); p.position.copy(V); p.castShadow = true; G.add(p); }
    const truss = new THREE.Mesh(new THREE.BoxGeometry(B * 2 + 3, 1.6, 1.2), steel);
    at(M, i0, 0, 8.6, V); truss.position.copy(V); truss.rotation.y = hd; truss.castShadow = true; G.add(truss);
    const banTex = canvasTex(1024, 128, (g) => {
      g.fillStyle = "#111"; g.fillRect(0, 0, 1024, 128);
      for (let k = 0; k < 32; k++) for (let j = 0; j < 2; j++) { g.fillStyle = (k + j) % 2 ? "#fff" : "#111"; g.fillRect(k * 32, j * 16, 32, 16); g.fillRect(k * 32, 96 + j * 16, 32, 16); }
      g.font = "italic 900 58px 'Segoe UI', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#ffd34d";
      g.fillText(layout ? courseById(TRK.course).name.toUpperCase() : "DRIFT DISTRICT RACEWAY", 512, 64);
    });
    for (const side of [1, -1]) {
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(B * 2 + 2.6, 1.5), new THREE.MeshBasicMaterial({ map: banTex, toneMapped: false }));
      at(M, i0, 0, 8.6, V); ban.position.copy(V); ban.position.x -= M.tx[i0] * 0.62 * side; ban.position.z -= M.tz[i0] * 0.62 * side;
      ban.rotation.y = hd + (side > 0 ? Math.PI : 0); G.add(ban);
    }
    for (let k = 0; k < 5; k++) {
      const m = new THREE.MeshBasicMaterial({ color: 0x220606, toneMapped: false });
      const l = new THREE.Mesh(new THREE.CircleGeometry(0.42, 18), m);
      at(M, i0, -3.2 + k * 1.6, 7.25, V); l.position.copy(V); l.position.x -= M.tx[i0] * 0.64; l.position.z -= M.tz[i0] * 0.64;
      l.rotation.y = hd + Math.PI; G.add(l); TRK.lights.push(m);
    }
    const standMat = new THREE.MeshStandardMaterial({ color: 0x9aa0aa, roughness: 0.6, side: THREE.DoubleSide }), roofMat = new THREE.MeshStandardMaterial({ color: 0xc0262c, roughness: 0.5, side: THREE.DoubleSide });
    const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.8, 0.35), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), 3000);
    let nc = 0;
    const shirt = [0xff4f4f, 0x4fa3ff, 0xffd34d, 0xffffff, 0x2ee6d0, 0xff4fd8, 0x222222, 0x7ad77a];
    for (const side of [1, -1]) {
      for (let tier = 0; tier < 7; tier++) {
        const l0 = side * (B + 3.15 + tier * 1.7), l1 = side * (B + 3.15 + (tier + 1) * 1.7), yT = 1 + tier * 1.0;
        ribbon(M, Math.min(l0, l1), Math.max(l0, l1), yT, yT, 10, standMat, M.N - 42, M.N + 40);
        ribbon(M, l0, l0, yT - 1, yT, 10, standMat, M.N - 42, M.N + 40);
        const lat = side * (B + 4 + tier * 1.7);
        for (let i = M.N - 40; i < M.N + 40; i += 2) {
          const j = i % M.N, hd2 = Math.atan2(M.tx[j], M.tz[j]);
          for (let c = 0; c < 4 && nc < 3000; c++) {
            if (Math.random() < 0.18) continue;
            at(M, j, lat + (Math.random() - 0.5) * 0.6, 1 + tier * 1.0 + 0.4, V);
            V.x += M.tx[j] * (c * 1.5 - 2.2); V.z += M.tz[j] * (c * 1.5 - 2.2);
            Q.setFromAxisAngle(Y, hd2 + (side > 0 ? -Math.PI / 2 : Math.PI / 2)); S3.set(1, 0.9 + Math.random() * 0.3, 1);
            M4.compose(V, Q, S3); crowd.setMatrixAt(nc, M4); crowd.setColorAt(nc++, tmpC.setHex(shirt[(Math.random() * shirt.length) | 0]));
          }
        }
      }
      ribbon(M, side * (B + 2), side * (B + 17), 11.5, 13.5, 10, roofMat, M.N - 42, M.N + 40).castShadow = true;
    }
    crowd.count = nc; crowd.instanceColor.needsUpdate = true; G.add(crowd);
    TRK.crowd = crowd;
  }
  /* --- trackside: light towers, billboards, chevrons on tight corners --- */
  {
    const pole = new THREE.MeshStandardMaterial({ color: 0x3a3d45, metalness: 0.6, roughness: 0.5 }), lamp = neonMat(0xfff1d0, 2.6), B = M.bar;
    for (let i = 0; i < M.N; i += 26) {
      if (inRange(i, TRK.tunnel) || inRange(i, TRK.bridge)) continue;
      const side = (Math.floor(i / 26) % 2) ? 1 : -1;
      if (insideOther(M, M.px[i] + M.tz[i] * side * (B + 1.6), M.pz[i] - M.tx[i] * side * (B + 1.6), 2)) continue;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 12, 6), pole); at(M, i, side * (B + 1.6), 6, V); p.position.copy(V); G.add(p);
      const l = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.25, 0.6), lamp); at(M, i, side * (B + 0.4), 12, V); l.position.copy(V); l.rotation.y = Math.atan2(M.tx[i], M.tz[i]); G.add(l);
    }
    const ads = [["AYAN AUTOS", "#2ee6d0", "#120f1a"], ["NITRO", "#ffffff", "#1f4f9a"], ["DRIFT DISTRICT", "#ffd34d", "#16171b"], ["RACE HQ", "#ffe2c2", "#8a1c2b"],
      ["SUNSET HEIGHTS", "#16171b", "#f2c12e"], ["THE DOCKS", "#ffffff", "#2c8a5a"], ["FULL THROTTLE", "#ff4fd8", "#120f1a"], ["SLIPSTREAM", "#16171b", "#e6e6e3"]];
    let ai = 0;
    for (let i = 60; i < M.N; i += Math.floor(M.N / 10)) {
      if (inRange(i, TRK.tunnel) || inRange(i, TRK.bridge)) continue;
      const [t, fg, bg] = ads[ai++ % ads.length];
      const side = ai % 2 ? 1 : -1;
      if (insideOther(M, M.px[i] + M.tz[i] * side * (B + 3.5), M.pz[i] - M.tx[i] * side * (B + 3.5), 8)) continue;
      const tx = canvasTex(512, 128, (g) => { g.fillStyle = bg; g.fillRect(0, 0, 512, 128); g.font = "italic 900 62px 'Segoe UI', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = fg; g.fillText(t, 256, 66); });
      const b = new THREE.Mesh(new THREE.PlaneGeometry(16, 4), new THREE.MeshBasicMaterial({ map: tx, side: THREE.DoubleSide }));
      at(M, i, side * (B + 3.5), 4.2, V); b.position.copy(V); b.rotation.y = Math.atan2(-side * M.tz[i], side * M.tx[i]);
      G.add(b);
      for (const e of [-6, 6]) { const lg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 4.4, 0.3), pole); lg.position.copy(V); lg.position.y -= 3.1; lg.position.x += M.tx[i] * e; lg.position.z += M.tz[i] * e; G.add(lg); }
    }
    const chevTex = canvasTex(128, 128, (g) => { g.fillStyle = "#c0262c"; g.fillRect(0, 0, 128, 128); g.fillStyle = "#fff"; g.beginPath(); g.moveTo(30, 14); g.lineTo(78, 64); g.lineTo(30, 114); g.lineTo(54, 114); g.lineTo(102, 64); g.lineTo(54, 14); g.fill(); });
    const chevMat = new THREE.MeshBasicMaterial({ map: chevTex, side: THREE.DoubleSide });
    for (let i = 0; i < M.N; i += 4) {
      const a = (i - 6 + M.N) % M.N, b = (i + 6) % M.N;
      const turn = M.tx[a] * M.tz[b] - M.tz[a] * M.tx[b];
      if (Math.abs(turn) < 0.33) continue;
      const side = turn > 0 ? 1 : -1;
      if (insideOther(M, M.px[i] + M.tz[i] * side * B, M.pz[i] - M.tx[i] * side * B, 1)) continue;
      const c = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), chevMat);
      at(M, i, side * (B - 0.05), 2.3, V); c.position.copy(V);
      c.rotation.y = Math.atan2(-side * M.tz[i], side * M.tx[i]); c.scale.x = side;
      G.add(c);
    }
  }
  /* --- pickups on the road: nitro, overdrive, repair, ammo --- */
  {
    const KINDS = { N: [0x3aa0ff, "NITRO"], O: [0xb04aff, "OVERDRIVE"], R: [0x4adf6a, "REPAIR"], A: [0xffc23a, "AMMO"] };
    const canG = new THREE.CylinderGeometry(0.42, 0.42, 1.2, 14), capG = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 10), ringG = new THREE.TorusGeometry(1.05, 0.07, 6, 28);
    const plan = [];
    const seq = "NANRNONANRNO";
    for (let k = 0; k < seq.length; k++) { let i = Math.round(((k + 0.5) / seq.length) * M.N) % M.N; if (i < 50) i += 60; plan.push([M, i, ((k % 3) - 1) * 4.2, seq[k]]); }
    for (const P of TRK.paths.slice(1)) { plan.push([P, Math.round(P.N * 0.42), 0, "O"]); plan.push([P, Math.round(P.N * 0.2), -2.5, "N"]); }
    for (const [P, i, lat, kind] of plan) {
      if (P.gap[i]) continue;
      const [col] = KINDS[kind];
      const g = new THREE.Group();
      const glow = neonMat(col, 1.8), body = new THREE.MeshStandardMaterial({ color: col, metalness: 0.6, roughness: 0.25, emissive: col, emissiveIntensity: 0.4 });
      const can = new THREE.Mesh(canG, body); g.add(can);
      const cap = new THREE.Mesh(capG, rcMats.rim); cap.position.y = 0.75; g.add(cap);
      const ring = new THREE.Mesh(ringG, glow); ring.rotation.x = Math.PI / 2; ring.position.y = -0.85; g.add(ring);
      at(P, i, lat, 1.4, V); g.position.copy(V);
      G.add(g);
      TRK.pickups.push({ g, kind, label: KINDS[kind][1], x: V.x, y: V.y, z: V.z, t: 0 });
    }
  }
  /* --- minimap of the circuit --- */
  {
    const Bh = TRK.BGH, c = document.createElement("canvas"); c.width = c.height = Bh * 2;
    const g = c.getContext("2d");
    g.fillStyle = urban ? "#282e42" : "#2c3a2a"; g.fillRect(0, 0, Bh * 2, Bh * 2);
    if (coast) { g.fillStyle = "#2c6b86"; g.fillRect(0,Bh+632,Bh*2,Bh); }
    g.strokeStyle = "#2c6b86"; g.lineWidth = 34; g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath(); RIVER.forEach(([x, z], k) => (k ? g.lineTo(Bh - x, Bh - z) : g.moveTo(Bh - x, Bh - z))); g.stroke();
    g.fillStyle = "#2c6b86"; g.beginPath(); g.arc(Bh - LAKE.x, Bh - LAKE.z, LAKE.r, 0, Math.PI * 2); g.fill();
    for (const P of TRK.paths.slice(1).concat([M])) {
      const path = () => { g.beginPath(); const n = P.closed ? P.N + 1 : P.N; for (let k = 0; k < n; k++) { const j = k % P.N; if (P.gap[j]) { g.moveTo(Bh - P.px[j], Bh - P.pz[j]); continue; } k ? g.lineTo(Bh - P.px[j], Bh - P.pz[j]) : g.moveTo(Bh - P.px[j], Bh - P.pz[j]); } };
      g.strokeStyle = P === M ? "#d8d4cc" : "#f2c12e"; g.lineWidth = P.half * 2 + 6; path(); g.stroke();
      g.strokeStyle = P.kind === "dirt" ? "#7d6446" : "#4a4b52"; g.lineWidth = P.half * 2; path(); g.stroke();
    }
    g.save(); g.translate(Bh - M.px[0], Bh - M.pz[0]); g.rotate(-Math.atan2(M.tx[0], M.tz[0]));
    for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? "#111" : "#fff"; g.fillRect(-9 + k * 3, -2, 3, 4); }
    g.restore();
    if (finish) {
      g.fillStyle = "#ffd34d"; g.beginPath(); g.arc(Bh-M.px[finish],Bh-M.pz[finish],18,0,2*Math.PI); g.fill();
    }
    TRK.bg = c;
  }
  TRK.N = M.N; TRK.L = M.L;
  console.info(`[raceway] built in ${Math.round(performance.now() - t0)} ms · lap ${Math.round(M.L)} m · ${TRK.paths.length - 1} shortcuts`);
}

export function init() {
  /* ---------- the raceway (built the first time anyone needs it) ---------- */
  TO = { x: 0, z: 4400 };
                  // far outside the city: nothing from town is visible from here
  // layout traced from the reference map (image pixels -> metres; the in-game map shows it the same way round)
  IMG = (px, py) => [-(px - 510) * 1.05 + 200, -(py - 430) * 1.05 - 135];
  MAIN_PTS = [
    [230, 385], [420, 322], [620, 256], [865, 172],                     // main straight, up to the far hairpin
    [918, 176], [938, 220], [912, 266], [845, 298],                     // tight right-hand hairpin
    [765, 345], [690, 445], [615, 545], [545, 628],                     // the long diagonal down
    [488, 676], [440, 668], [428, 630], [455, 580],                     // bottom hairpin
    [520, 480], [575, 395], [590, 360], [578, 335], [550, 328], [522, 342],   // up the infield to the teardrop
    [440, 400], [340, 470], [280, 520],                                 // back down through the infield (tunnel)
    [235, 565], [190, 625], [140, 675], [95, 640], [82, 580], [100, 500], [150, 430],   // the big left sweeper home
  ].map(([x, y]) => IMG(x, y));
  START_AT = IMG(320, 356);
  // shortcuts: [name, split near, via, merge near, half width, kind]
  BRANCH_DEFS = [
    ["DIRT JUMPS", IMG(300, 362), [IMG(400, 268), IMG(560, 215), IMG(700, 170)], IMG(790, 197), 6.5, "dirt"],
    ["RIVER JUMP", IMG(812, 318), [IMG(800, 420), IMG(740, 500), IMG(660, 590)], IMG(565, 610), 7, "jump"],
  ];
  RIVER = [[1300, 640], [1050, 580], [860, 545], [722, 522], [640, 505], [600, 488]].map(([x, y]) => IMG(x, y));
  LAKE = { x: IMG(585, 475)[0], z: IMG(585, 475)[1], r: 26 };
  KERB = 1.3;
  TRK = freshTrack("raceway-1");
  base = { TRK, RIVER, LAKE };
  onTrackPos = (x, z) => Math.abs(z - TO.z) < 1500 && Math.abs(x - TO.x) < 1500;
  inRange = (i, r) => (r[0] <= r[1] ? i >= r[0] && i <= r[1] : i >= r[0] || i <= r[1]);
  pathY = (P, i, lat) => P.E[i] + lat * P.B[i];
}
