// stage 15.5b: breakable windows on the instanced traffic cars (07-traffic.js). Every traffic shape's glass mesh is
// cut once into four zones (0 windscreen, 1 rear window, 2 the +x side, 3 the -x side; the same facings as a full
// car's panes in glass-break.js), each zone its own instanced mesh. A car with whole glass is drawn by the shape's
// one whole-glass mesh as before; only a car with broken glass is drawn by the zone meshes, minus its broken zones,
// so the usual frame costs no extra draw calls. A slot's broken zones are a bitmask (t.glassZ), cleared when the slot
// becomes a fresh car; a wreck has no glass at all. A bullet (applyHit in 18-combat-core.js) breaks the zone its ray
// meets in the car's glasshouse box; shards fall and the glass sound plays. Carjacking carries the broken zones over
// to the drivable car's panes and back when it returns to traffic (09-carjack.js). Local only: a guest's broken
// traffic glass isn't sent to the host or the other players.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { sfxGlass } from "./37-audio.js";
import { TSHAPE, shapeKey } from "./07-traffic.js";
import { NEWMAP } from "./map-mode.js";
import { breakPane, glassOf } from "./glass-break.js";

const GROUPS = [];   // every shape / heavy type that has glass: { G, whole, zones[4], n, zn[4], geos: { classic, neu }, box }
let HEAVY_REF = null;
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0), EMPTY = new THREE.BufferGeometry();
export const ALL_GLASS = 15;

// cut a glass geometry into the four zones (non-indexed copies; attributes kept)
export function splitZones(src) {
  if (!src || !src.attributes || !src.attributes.position || !src.attributes.position.count) return { zones: [EMPTY, EMPTY, EMPTY, EMPTY], box: null };
  const g = src.index ? src.toNonIndexed() : src;
  const P = g.attributes.position.array, nT = Math.floor(g.attributes.position.count / 3);
  const box = new THREE.Box3().setFromBufferAttribute(g.attributes.position);
  const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const hx = Math.max(0.05, (box.max.x - box.min.x) / 2), hz = Math.max(0.05, (box.max.z - box.min.z) / 2);
  const zoneOf = new Uint8Array(nT);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
  for (let t = 0; t < nT; t++) {
    const i = t * 9;
    a.set(P[i], P[i + 1], P[i + 2]); b.set(P[i + 3], P[i + 4], P[i + 5]); c.set(P[i + 6], P[i + 7], P[i + 8]);
    n.subVectors(b, a).cross(e.subVectors(c, a));
    const x = (a.x + b.x + c.x) / 3, z = (a.z + b.z + c.z) / 3;
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let side;
    if (ay > 0.8 * n.length() && ay >= ax && ay >= az) side = Math.abs(x - cx) / hx > Math.abs(z - cz) / hz;   // (a flat top edge)
    else side = ax >= az;
    zoneOf[t] = side ? (x >= 0 ? 2 : 3) : z >= cz ? 0 : 1;
  }
  const zones = [0, 1, 2, 3].map((zn) => {
    const tris = [];
    for (let t = 0; t < nT; t++) if (zoneOf[t] === zn) tris.push(t);
    if (!tris.length) return EMPTY;
    const out = new THREE.BufferGeometry();
    for (const name in g.attributes) {
      const at = g.attributes[name], s = at.itemSize, arr = new at.array.constructor(tris.length * 3 * s);
      tris.forEach((t, k) => arr.set(at.array.subarray(t * 3 * s, (t + 1) * 3 * s), k * 3 * s));
      out.setAttribute(name, new THREE.BufferAttribute(arr, s, at.normalized));
    }
    out.computeBoundingSphere();
    return out;
  });
  if (g !== src) g.dispose();
  return { zones, box };
}

// once, at the end of 07-traffic.js init: the glass mesh of each shape and heavy type leaves the per-part loops
// (S.glass / H.glass are deleted there) and is drawn from here
export function initTrafficGlass(tshape, heavy) {
  HEAVY_REF = heavy;
  for (const set of [tshape, heavy]) for (const key in set) {
    const G = set[key], whole = G.glass;
    if (!whole) continue;
    const classic = splitZones(G.classic ? G.classic.glass : whole.geometry);
    const neu = G.neu && G.neu.glass ? splitZones(G.neu.glass) : null;
    const zones = [0, 1, 2, 3].map(() => {
      const m = new THREE.InstancedMesh(EMPTY, whole.material, whole.instanceMatrix.count);
      m.frustumCulled = false; m.castShadow = whole.castShadow; m.renderOrder = whole.renderOrder;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false;
      if (scene) scene.add(m);
      return m;
    });
    const tg = { G, whole, zones, n: 0, zn: [0, 0, 0, 0], geos: { classic: { geo: whole.geometry, ...classic }, neu: neu && { geo: G.neu.glass, ...neu } }, on: null, box: null };
    G.tg = tg;
    delete G.glass;   // (syncTrafficModels and the part loops skip it now; the geometry swap is done in glassEnd)
    useGeos(tg, !!G.on);
    GROUPS.push(tg);
  }
}
function useGeos(tg, on) {
  tg.on = on;
  const s = (on && tg.geos.neu) || tg.geos.classic;
  tg.whole.geometry = s.geo || EMPTY;
  tg.zones.forEach((m, z) => (m.geometry = s.zones[z]));
  tg.box = s.box; tg.has = s.zones.map((g) => g !== EMPTY);
}
// the glass box and zones of a type: its glass mesh, or (no glass mesh in this look: the classic truck and bus) the
// plain dark-glass boxes it carries
const _bx = new THREE.Box3(), _bv = new THREE.Vector3();
function glassShape(ty) {
  const tg = groupOf(ty);
  if (tg && tg.box) return { box: tg.box, has: tg.has, tg };
  if (!ty.glass || ty.bike) return null;
  if (!ty._gShape) {
    const box = new THREE.Box3(), has = [false, false, false, false];
    for (const g of ty.glass) {
      box.union(_bx.setFromCenterAndSize(_bv.set(0, g[3], g[4]), new THREE.Vector3(g[0], g[1], g[2])));
      if (g[2] < 0.3) has[g[4] >= 0 ? 0 : 1] = true; else has[2] = has[3] = true;
    }
    ty._gShape = { box, has, tg };
  }
  return ty._gShape;
}
const groupOf = (ty) => {
  const sk = shapeKey(ty), G = (sk && TSHAPE[sk]) || (HEAVY_REF && HEAVY_REF[ty.name]);
  return G && G.tg ? G.tg : null;
};

// a slot's broken zones: cleared when it holds another car (online the host recycles slots under a guest)
const bits = (t) => {
  if (t._gTy !== t.type || t._gCol !== t.col) { t._gTy = t.type; t._gCol = t.col; t.glassZ = 0; }
  return t.wreck ? ALL_GLASS : t.glassZ || 0;
};
export function setTrafficGlass(t, z) { t._gTy = t.type; t._gCol = t.col; t._gWreck = !!t.wreck; t.glassZ = z & ALL_GLASS; }
export const trafficGlass = (t) => (t.mode === "off" ? 0 : bits(t));

// per frame (renderTraffic): begin, one put per drawn shaped / heavy car (m = its matrix), end
export function glassBegin() {
  for (const tg of GROUPS) { tg.n = 0; tg.zn[0] = tg.zn[1] = tg.zn[2] = tg.zn[3] = 0; }
}
export function glassPut(G, t, m) {
  const tg = G.tg;
  if (!tg) return;
  const z = bits(t);
  if (t.wreck !== !!t._gWreck) { t._gWreck = !!t.wreck; if (t.wreck) wreckShards(t); }
  if (!z) { tg.whole.setMatrixAt(tg.n++, m); return; }
  for (let q = 0; q < 4; q++) if (!(z & (1 << q))) tg.zones[q].setMatrixAt(tg.zn[q]++, m);
}
export function glassEnd() {
  for (const tg of GROUPS) {
    if (tg.on !== !!tg.G.on) useGeos(tg, !!tg.G.on);
    tg.whole.count = tg.n; tg.whole.visible = tg.n > 0; tg.whole.instanceMatrix.needsUpdate = true;
    for (let q = 0; q < 4; q++) {
      const m = tg.zones[q], c = tg.zn[q];
      m.count = c; m.visible = c > 0;
      if (c) m.instanceMatrix.needsUpdate = true;
    }
  }
}
// the plain dark-glass boxes some types carry (07-traffic.js tGlass: truck and bus windscreens, van and bus side bands)
export function glassBoxGone(t, g) {
  if (t.type.bike) return false;   // (a bike's "glass" box is its rider's legs)
  const z = bits(t);
  if (!z) return false;
  if (z === ALL_GLASS) return true;
  if (g[2] < 0.3) return !!(z & (g[4] >= 0 ? 1 : 2));
  return !!(z & 12);
}

// a bullet: point = where it met the traffic car's hit box (rayHit), dir = its direction. Breaks the zone whose
// glass its ray meets inside the car (a shot into the paint below the windows breaks nothing). Returns the zone or -1.
const _l = new THREE.Vector3(), _ld = new THREE.Vector3(), _w = new THREE.Vector3();
export function shootTrafficGlass(t, point, dir) {
  if (!t || t.mode === "off" || t.wreck || !point || !dir) return -1;
  const gs = glassShape(t.type);
  if (!gs) return -1;
  const c = Math.cos(t.heading), s = Math.sin(t.heading), base = NEWMAP ? t.pos.y || 0 : 0;
  const dx = point.x - t.pos.x, dz = point.z - t.pos.z;
  _l.set(dx * c - dz * s, point.y - base, dx * s + dz * c);
  _ld.set(dir.x * c - dir.z * s, dir.y, dir.x * s + dir.z * c);
  if (_ld.lengthSq() < 1e-10) return -1;
  _ld.normalize();
  _l.addScaledVector(_ld, -0.05);
  const B = gs.box, mn = [B.min.x - 0.03, B.min.y, B.min.z - 0.03], mx = [B.max.x + 0.03, B.max.y + 0.02, B.max.z + 0.03];
  const o = [_l.x, _l.y, _l.z], d = [_ld.x, _ld.y, _ld.z];
  // entry into the glass box (it may stick out past the hit box a little, like a bus windscreen: then the entry lies
  // just behind the point, and still counts)
  let t0 = -1.5, t1 = 8, ax = -1, sg = 0;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) { if (o[i] < mn[i] || o[i] > mx[i]) return -1; continue; }
    let a = (mn[i] - o[i]) / d[i], b = (mx[i] - o[i]) / d[i], si = -1;
    if (a > b) { [a, b] = [b, a]; si = 1; }
    if (a > t0) { t0 = a; ax = i; sg = si; }
    t1 = Math.min(t1, b);
    if (t0 > t1 || t1 < 0) return -1;
  }
  if (ax < 0) return -1;
  if (ax === 1) return -1;   // the roof is paint
  const zone = ax === 0 ? (sg > 0 ? 2 : 3) : sg > 0 ? 0 : 1;
  if (!gs.has[zone] || bits(t) & (1 << zone)) return -1;
  t.glassZ = (t.glassZ || 0) | (1 << zone);
  // world point on the glass, and its outward facing
  const lx = o[0] + d[0] * t0, ly = o[1] + d[1] * t0, lz = o[2] + d[2] * t0;
  _w.set(t.pos.x + lx * c + lz * s, base + ly, t.pos.z - lx * s + lz * c);
  const nx = ax === 0 ? sg : 0, nz = ax === 2 ? sg : 0;
  shower(_w, nx * c + nz * s, -nx * s + nz * c, base, t.vel, dir, 18);
  sfxGlass(_w.x, _w.y, _w.z, ax === 2 ? 0.9 : 0.6);
  return zone;
}
function wreckShards(t) {
  const gs = glassShape(t.type);
  if (!gs) return;
  const B = gs.box, base = NEWMAP ? t.pos.y || 0 : 0;
  _w.set(t.pos.x, base + (B.min.y + B.max.y) / 2, t.pos.z);
  shower(_w, 0, 0, base, t.vel, null, 14, 1.4);
}

// ---- falling shards (own small pool, stepped as it draws, like glass-break.js's)
const SHARDS = 160;
let mesh = null, head = 0, lastT = 0;
const shards = [];
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _sc = new THREE.Vector3(), _mm = new THREE.Matrix4();
function setup() {
  if (mesh) return mesh;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.4, 0, 0.55, -0.3, 0, 0.05, 0.6, 0], 3));
  g.computeVertexNormals();
  mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xcfe2ee, metalness: 0.5, roughness: 0.08, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }), SHARDS);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.renderOrder = 3; mesh.visible = false;
  for (let i = 0; i < SHARDS; i++) { mesh.setMatrixAt(i, ZERO); shards.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), s: 0, life: 0, floor: 0 }); }
  mesh.onBeforeRender = () => { const now = performance.now() / 1000, dt = Math.min(0.05, Math.max(0, now - lastT)); lastT = now; if (dt > 0) stepTrafficShards(dt); };
  if (scene) scene.add(mesh);
  return mesh;
}
export function stepTrafficShards(dt) {
  if (!mesh) return 0;
  let alive = 0;
  for (let i = 0; i < SHARDS; i++) {
    const s = shards[i];
    if (s.life <= 0) continue;
    s.life -= dt;
    if (s.life <= 0) { mesh.setMatrixAt(i, ZERO); continue; }
    alive++;
    if (s.p.y > s.floor) {
      s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.r.addScaledVector(s.w, dt);
      if (s.p.y <= s.floor) { s.p.y = s.floor + 0.004; s.v.set(0, 0, 0); s.r.set(-Math.PI / 2, 0, s.r.z); s.w.set(0, 0, 0); }
    }
    const k = s.s * Math.min(1, s.life / 0.6);
    _mm.compose(s.p, _q.setFromEuler(_e.set(s.r.x, s.r.y, s.r.z)), _sc.set(k, k, k));
    mesh.setMatrixAt(i, _mm);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (!alive) mesh.visible = false;
  return alive;
}
function shower(p, nx, nz, floorY, vel, push, n, spread = 0.45) {
  const M = setup();
  M.visible = true; lastT = performance.now() / 1000;
  for (let i = 0; i < n; i++) {
    const s = shards[head];
    head = (head + 1) % SHARDS;
    s.p.set(p.x + (Math.random() - 0.5) * spread, p.y + (Math.random() - 0.5) * spread * 0.5, p.z + (Math.random() - 0.5) * spread);
    const out = 0.6 + Math.random() * 2;
    s.v.set(nx * out + (Math.random() - 0.5) * 1.6 + (vel ? vel.x * 0.5 : 0), Math.random() * 1.5, nz * out + (Math.random() - 0.5) * 1.6 + (vel ? vel.z * 0.5 : 0));
    if (push) { s.v.x += push.x * 2; s.v.z += push.z * 2; }
    s.r.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    s.w.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
    s.s = 0.025 + Math.random() * 0.05;
    s.life = 2 + Math.random() * 1.5;
    s.floor = floorY + 0.02;
  }
}

// carjacking: the drivable twin (buildFromTraffic) gets the same windows broken, quietly
export function glassToVehicle(t, v) {
  const z = trafficGlass(t);
  if (!z || !v) return 0;
  const G = glassOf(v);
  if (!G) return 0;
  let n = 0;
  for (const p of G.panes) {
    const gone = p.face === 4 ? z === ALL_GLASS : !!(z & (1 << p.face));
    if (gone && breakPane(v, p, { shards: false, sound: false })) n++;
  }
  return n;
}
// and back: a returned car keeps the zones any of whose panes were broken
export function glassFromVehicle(v, t) {
  let z = 0;
  if (v && v.glass) for (const p of v.glass.panes) if (p.broken && p.face < 4) z |= 1 << p.face;
  setTrafficGlass(t, z);
  return z;
}
