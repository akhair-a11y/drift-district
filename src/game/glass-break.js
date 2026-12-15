// stage 15.5: breakable car windows. Every window of a full vehicle (the car you drive, police, parked cars that
// woke up, emergency vehicles) is split into panes the first time its glass is hit, and each pane breaks on its own:
//   a bullet breaks the pane it actually hits (ray against the car's own meshes; paint in front of the glass stops it)
//   a hard crash or a blast (damageVehicle, amount > GLASS_CRASH) breaks the pane nearest the hit, two on a big one
//   a wreck (explodeVehicle) loses every pane; repairVehicle puts all the glass back
// Window glass geometry is often shared between cars (model parts from car-model.js), so a car gets its own copy of a
// glass mesh's geometry the first time it breaks, and repair puts the shared one back. A broken pane's triangles are
// collapsed to points (nothing drawn, nothing for a ray to hit), and pale shards fall from it onto the road.
// Panes: the glass triangles of one mesh grouped by which way they face in the car (front, rear, left, right, top: only
// glass lying almost flat, so a steeply raked windscreen stays "front"), then into pieces that touch or lie within 3 cm
// of each other (an inner and outer skin stay one pane; a flat strip running on from a windscreen or rear window joins
// it, so one screen is one pane), and long side glass (a bus, a one-piece glasshouse) is cut into ~1 m panes. Local
// only: a friend's car isn't broken here. Instanced traffic breaks by zones instead (traffic-glass.js, 15.5b).
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { sfxGlass } from "./37-audio.js";

export const GLASS_CRASH = 14;   // crash or blast damage above this breaks the nearest pane (about 75 km/h into a wall)
const isWin = (m) => !!m && m.transparent && m.opacity > 0.4 && m.opacity < 0.95 && !m.map &&
  m.type !== "MeshBasicMaterial" && m.blending !== THREE.AdditiveBlending;
// a window material: stock, tinted (15.3), or the cracked/sooty copy of one (damage-look.js)
export const isGlassMat = (m) => !!m && (isWin(m) || !!(m.userData && m.userData.damaged && isWin(m.userData.src)));
const matAt = (o, gi) => (Array.isArray(o.material) ? o.material[gi] : o.material);
const shown = (o, root) => { for (let p = o; p && p !== root; p = p.parent) if (!p.visible) return false; return true; };

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _n3 = new THREE.Matrix3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();
const _w = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3();
const rc = new THREE.Raycaster();

// glass triangles of a geometry (non-indexed): [triangle index, ...] for every group drawn with a window material
function glassTris(o, g) {
  const n = g.attributes.position.count, out = [];
  const groups = Array.isArray(o.material) ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
  for (const gr of groups) {
    if (!isGlassMat(matAt(o, gr.materialIndex))) continue;
    const end = Math.min(n, gr.start + (Number.isFinite(gr.count) ? gr.count : n));
    for (let i = gr.start; i + 2 < end; i += 3) out.push(i / 3);
  }
  return out;
}
const hasGlass = (o) => [].concat(o.material).some(isGlassMat);

// split one mesh's glass triangles into panes. pos: the (non-indexed) position array; toCar: mesh -> car space
export function splitPanes(pos, tris, toCar) {
  _n3.getNormalMatrix(toCar);
  const T = tris.map((t) => {
    const i = t * 9;
    _a.set(pos[i], pos[i + 1], pos[i + 2]); _b.set(pos[i + 3], pos[i + 4], pos[i + 5]); _c.set(pos[i + 6], pos[i + 7], pos[i + 8]);
    _e1.subVectors(_b, _a); _e2.subVectors(_c, _a);
    const nl = _e1.clone().cross(_e2), area = nl.length() / 2;
    const n = nl.applyMatrix3(_n3).normalize();
    const c = _a.clone().add(_b).add(_c).multiplyScalar(1 / 3).applyMatrix4(toCar);
    return { t, n, c, area };
  });
  // which way each triangle faces: the axis from its normal, the side from where it sits (so the inner face of a
  // window, whose normal points into the car, goes with its outer face)
  let z0 = Infinity, z1 = -Infinity;
  for (const q of T) { z0 = Math.min(z0, q.c.z); z1 = Math.max(z1, q.c.z); }
  const zm = (z0 + z1) / 2;
  for (const q of T) {
    const ax = Math.abs(q.n.x), ay = Math.abs(q.n.y), az = Math.abs(q.n.z);
    q.f = ay > 0.95 && ay >= ax && ay >= az ? 4 : ax >= az ? (q.c.x >= 0 ? 2 : 3) : (q.c.z >= zm ? 0 : 1);
  }
  // pieces: triangles of one facing that share a corner (welded at 0.1 mm). First, nearly flat glass that runs on from
  // a windscreen or rear window (a raked screen curving into the roof) and leans the same way takes that window's
  // facing, spreading strip by strip, so one screen is one pane
  const at = new Map(), corner = (i) => Math.round(pos[i] * 1e4) + "," + Math.round(pos[i + 1] * 1e4) + "," + Math.round(pos[i + 2] * 1e4);
  T.forEach((q, k) => { const i = q.t * 9; q.keys = [corner(i), corner(i + 3), corner(i + 6)]; for (const key of q.keys) { const l = at.get(key); if (l) l.push(k); else at.set(key, [k]); } });
  const todo = [];
  T.forEach((q, k) => { if (q.f < 2) todo.push(k); });
  while (todo.length) {
    const q = T[todo.pop()];
    for (const key of q.keys) for (const k of at.get(key)) {
      const r = T[k];
      if (r.f === 4 && (q.f === 0 ? r.n.z > 0.1 : r.n.z < -0.1)) { r.f = q.f; todo.push(k); }
    }
  }
  const par = T.map((_, i) => i);
  const find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  for (const l of at.values()) for (let j = 1; j < l.length; j++) for (let i = 0; i < j; i++) if (T[l[i]].f === T[l[j]].f) par[find(l[j])] = find(l[i]);
  let comps = new Map();
  T.forEach((q, k) => {
    const r = find(k);
    let cp = comps.get(r);
    if (!cp) comps.set(r, (cp = { f: q.f, list: [], lo: new THREE.Vector3(Infinity, Infinity, Infinity), hi: new THREE.Vector3(-Infinity, -Infinity, -Infinity) }));
    cp.list.push(q); cp.lo.min(q.c); cp.hi.max(q.c);
  });
  comps = [...comps.values()];
  // pieces of one facing within 3 cm of each other are one pane (an inner and an outer skin, a seam)
  const near = (p, q) => p.f === q.f && p.lo.x <= q.hi.x + 0.03 && q.lo.x <= p.hi.x + 0.03 && p.lo.y <= q.hi.y + 0.03 &&
    q.lo.y <= p.hi.y + 0.03 && p.lo.z <= q.hi.z + 0.03 && q.lo.z <= p.hi.z + 0.03;
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < comps.length && !merged; i++)
      for (let j = i + 1; j < comps.length; j++)
        if (near(comps[i], comps[j])) {
          const p = comps[i], q = comps.splice(j, 1)[0];
          p.list.push(...q.list); p.lo.min(q.lo); p.hi.max(q.hi);
          merged = true; break;
        }
  }
  // long side glass is cut into panes about a metre long
  const panes = [];
  for (const cp of comps) {
    const len = cp.hi.z - cp.lo.z, k = cp.f >= 2 && cp.f <= 3 && len > 1.3 ? Math.ceil(len / 1.0) : 1;
    const parts = Array.from({ length: k }, () => []);
    for (const q of cp.list) parts[Math.min(k - 1, Math.floor(((q.c.z - cp.lo.z) / (len || 1)) * k))].push(q);
    for (const list of parts) if (list.length) panes.push(list);
  }
  // crumbs (a sliver at a corner) go with the nearest real pane
  const info = panes.map((list) => {
    const c = new THREE.Vector3(), n = new THREE.Vector3();
    let area = 0;
    for (const q of list) { c.addScaledVector(q.c, q.area); n.addScaledVector(q.n, q.area); area += q.area; }
    if (area > 0) c.multiplyScalar(1 / area); else c.copy(list[0].c);
    return { list, c, n, area };
  });
  const big = info.filter((p) => p.area >= 0.01);
  const out = big.length ? big : info;
  if (big.length) for (const p of info) if (p.area < 0.01) {
    let best = big[0];
    for (const b of big) if (b.c.distanceToSquared(p.c) < best.c.distanceToSquared(p.c)) best = b;
    best.list.push(...p.list);
  }
  return out.map((p) => {
    // outward: the side the pane sits on (a windscreen faces forward, a side window outward)
    const n = p.n.lengthSq() > 1e-8 ? p.n.clone().normalize() : new THREE.Vector3(0, 1, 0);
    const f = p.list[0].f, want = f === 4 ? null : f === 2 ? [0, 1] : f === 3 ? [0, -1] : f === 0 ? [2, 1] : [2, -1];
    if (want && Math.sign(n.getComponent(want[0])) !== want[1]) n.setComponent(want[0], want[1] * Math.max(0.3, Math.abs(n.getComponent(want[0]))));
    return { tris: Int32Array.from(p.list, (q) => q.t), c: p.c, n: n.normalize(), area: p.area, face: f, broken: false };
  });
}

// set up the glass of every window mesh that is showing (a car-mode switch shows other meshes: done on their first hit)
export function glassOf(v) {
  if (!v || !v.group) return null;
  const G = v.glass || (v.glass = { byMesh: new Map(), panes: [] });
  let fresh = null;
  v.group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || G.byMesh.has(o) || !o.geometry || !o.geometry.attributes.position) return;
    if (!shown(o, v.group) || !hasGlass(o)) return;
    (fresh || (fresh = [])).push(o);
  });
  if (!fresh) return G;
  v.group.updateMatrixWorld(true);
  _inv.copy(v.group.matrixWorld).invert();
  for (const o of fresh) {
    const src = o.geometry, geo = src.index ? src.toNonIndexed() : src.clone();
    const tris = glassTris(o, geo);
    const e = { mesh: o, src, geo, orig: null, panes: [], triPane: new Map() };
    G.byMesh.set(o, e);
    if (!tris.length) { geo.dispose(); continue; }   // (glass only in a material it isn't drawn with)
    o.geometry = geo;
    if (v.geoms) v.geoms.push(geo);
    e.orig = geo.attributes.position.array.slice();
    _m.multiplyMatrices(_inv, o.matrixWorld);
    for (const p of splitPanes(e.orig, tris, _m)) {
      p.e = e;
      e.panes.push(p); G.panes.push(p);
      for (const t of p.tris) e.triPane.set(t, p);
    }
  }
  return G;
}
const live = (v, p) => !p.broken && shown(p.e.mesh, v.group);

// ---- falling shards: one instanced mesh of small glass flakes, stepped as it draws (no hook in the main loop)
const SHARDS = 240;
let shardMesh = null, shardHead = 0, shardT = 0;
const shards = [];
const _q = new THREE.Quaternion(), _sc = new THREE.Vector3(), _mm = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function shardSetup() {
  if (shardMesh) return shardMesh;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.4, 0, 0.55, -0.3, 0, 0.05, 0.6, 0], 3));
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xcfe2ee, metalness: 0.5, roughness: 0.08, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
  shardMesh = new THREE.InstancedMesh(g, mat, SHARDS);
  shardMesh.frustumCulled = false; shardMesh.castShadow = false; shardMesh.renderOrder = 3;
  for (let i = 0; i < SHARDS; i++) { shardMesh.setMatrixAt(i, ZERO); shards.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: 0, life: 0, floor: 0 }); }
  shardMesh.visible = false;
  shardMesh.onBeforeRender = () => {
    const now = performance.now() / 1000, dt = Math.min(0.05, Math.max(0, now - shardT));
    shardT = now;
    if (dt > 0) stepShards(dt);
  };
  if (scene) scene.add(shardMesh);
  return shardMesh;
}
// a hidden tiny copy so the shard shader is compiled behind the loading screen, not on the first broken window
export function warmGlass(parent) {
  const M = shardSetup(), w = new THREE.InstancedMesh(M.geometry, M.material, 1);
  w.setMatrixAt(0, new THREE.Matrix4());
  parent.add(w);
  return w;
}
export function stepShards(dt) {
  if (!shardMesh) return 0;
  let alive = 0;
  for (let i = 0; i < SHARDS; i++) {
    const s = shards[i];
    if (s.life <= 0) continue;
    s.life -= dt;
    if (s.life <= 0) { shardMesh.setMatrixAt(i, ZERO); continue; }
    alive++;
    if (s.p.y > s.floor) {
      s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt);
      s.r.x += s.w.x * dt; s.r.y += s.w.y * dt; s.r.z += s.w.z * dt;
      if (s.p.y <= s.floor) {   // lands flat on the road and stays there a moment
        s.p.y = s.floor + 0.004; s.v.set(0, 0, 0); s.r.x = -Math.PI / 2; s.r.y = 0;
      }
    }
    const k = s.s * Math.min(1, s.life / 0.6);
    _mm.compose(s.p, _q.setFromEuler(s.r), _sc.set(k, k, k));
    shardMesh.setMatrixAt(i, _mm);
  }
  shardMesh.instanceMatrix.needsUpdate = true;
  if (!alive) shardMesh.visible = false;
  return alive;
}
function shower(v, p, n, push) {
  const M = shardSetup();
  if (!M.parent && scene) scene.add(M);
  M.visible = true; shardT = performance.now() / 1000;
  _w.copy(p.c).applyMatrix4(v.group.matrixWorld);
  _d.copy(p.n).transformDirection(v.group.matrixWorld);
  const floor = v.pos ? v.pos.y + 0.02 : _w.y - 1;
  const spread = Math.sqrt(Math.max(0.05, p.area)) * 0.5, vel = v.vel || _s.set(0, 0, 0);
  for (let i = 0; i < n; i++) {
    const s = shards[shardHead];
    shardHead = (shardHead + 1) % SHARDS;
    s.p.set(_w.x + (Math.random() - 0.5) * spread, _w.y + (Math.random() - 0.5) * spread * 0.6, _w.z + (Math.random() - 0.5) * spread);
    const out = 0.6 + Math.random() * 2.2;
    s.v.set(_d.x * out + (Math.random() - 0.5) * 1.6 + (vel.x || 0) * 0.5, _d.y * out + Math.random() * 1.5, _d.z * out + (Math.random() - 0.5) * 1.6 + (vel.z || 0) * 0.5);
    if (push) s.v.addScaledVector(push, 1.5 + Math.random() * 2);
    s.r.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    s.w.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
    s.s = 0.025 + Math.random() * 0.05;
    s.life = 2.2 + Math.random() * 1.6;
    s.floor = floor;
  }
}

// break one pane: its triangles collapse to points; shards and the sound unless quiet
export function breakPane(v, p, { push = null, shards = true, sound = true } = {}) {
  if (!p || p.broken) return false;
  p.broken = true;
  const pos = p.e.geo.attributes.position, a = pos.array;
  for (const t of p.tris) {
    const i = t * 9, x = (a[i] + a[i + 3] + a[i + 6]) / 3, y = (a[i + 1] + a[i + 4] + a[i + 7]) / 3, z = (a[i + 2] + a[i + 5] + a[i + 8]) / 3;
    for (let j = 0; j < 9; j += 3) { a[i + j] = x; a[i + j + 1] = y; a[i + j + 2] = z; }
  }
  pos.needsUpdate = true;
  v.glassBroken = (v.glassBroken || 0) + 1;
  if (shards || sound) v.group.updateMatrixWorld(true);
  if (shards) shower(v, p, Math.round(Math.min(28, Math.max(10, p.area * 30))), push);
  if (sound) { _w.copy(p.c).applyMatrix4(v.group.matrixWorld); sfxGlass(_w.x, _w.y, _w.z, p.area); }
  return true;
}

// a bullet: point = where it met the car's hit box (rayHit), dir = its direction. Breaks the pane it really hits.
const _o = new THREE.Vector3(), _dir = new THREE.Vector3();
export function shootGlass(v, point, dir) {
  if (!v || v.remote || !v.group || !point || !dir) return null;
  const G = glassOf(v);
  if (!G || !G.panes.some((p) => live(v, p))) return null;
  _dir.set(dir.x, dir.y, dir.z);
  if (_dir.lengthSq() < 1e-8) return null;
  _dir.normalize();
  _o.set(point.x, point.y, point.z).addScaledVector(_dir, -0.5);
  v.group.updateMatrixWorld(true);
  const glassy = [], solid = [];
  v.group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !shown(o, v.group)) return;
    if (G.byMesh.has(o)) glassy.push(o);
    else if ([].concat(o.material).some((m) => m && !m.transparent)) solid.push(o);
  });
  rc.set(_o, _dir); rc.near = 0; rc.far = 8;
  let hit = null;
  for (const h of rc.intersectObjects(glassy, false)) {
    if (isGlassMat(h.object.material && matAt(h.object, h.face ? h.face.materialIndex : 0))) {
      const p = G.byMesh.get(h.object).triPane.get(h.faceIndex);
      if (p && !p.broken) { hit = { h, p }; break; }
      continue;
    }
    if (!h.object.material || !matAt(h.object, h.face ? h.face.materialIndex : 0).transparent) return null;   // paint first
  }
  if (!hit) return null;
  rc.far = hit.h.distance - 0.01;   // anything solid in front of the glass (a pillar, a mirror) takes the bullet
  for (const h of rc.intersectObjects(solid, false)) { const m = matAt(h.object, h.face ? h.face.materialIndex : 0); if (m && !m.transparent) return null; }
  breakPane(v, hit.p, { push: _dir });
  return hit.p;
}

// a crash or a blast at (wx, wz): the nearest panes break (one, two on a big hit). Not for hits at the car's centre
// (a hard landing, a hit relayed from a friend's game, where no side is known)
export function crashGlass(v, amount, wx, wz) {
  if (!v || v.remote || !v.group || !(amount > GLASS_CRASH) || !v.pos) return 0;
  if (Math.hypot(wx - v.pos.x, wz - v.pos.z) < 0.5) return 0;
  const G = glassOf(v);
  if (!G) return 0;
  v.group.updateMatrixWorld(true);
  const list = G.panes.filter((p) => live(v, p)).map((p) => {
    _w.copy(p.c).applyMatrix4(v.group.matrixWorld);
    return { p, d: Math.hypot(_w.x - wx, _w.z - wz) };
  }).sort((a, b) => a.d - b.d);
  const n = Math.min(list.length, amount > 35 ? 2 : 1);
  for (let i = 0; i < n; i++) breakPane(v, list[i].p, { sound: i === 0 });
  return n;
}
// a wreck: every pane goes (fewer shards each, one sound)
export function shatterAll(v) {
  if (!v || v.remote || !v.group) return 0;
  const G = glassOf(v);
  if (!G) return 0;
  let n = 0;
  for (const p of G.panes) if (live(v, p)) { breakPane(v, p, { shards: n < 8, sound: n === 0 }); n++; }
  return n;
}
// repair: every glass mesh gets its own (shared) geometry back
export function restoreGlass(v) {
  const G = v && v.glass;
  if (!G) return;
  for (const e of G.byMesh.values()) {
    if (e.mesh.geometry === e.geo) e.mesh.geometry = e.src;
    if (e.orig) {
      e.geo.dispose();
      const k = v.geoms ? v.geoms.indexOf(e.geo) : -1;
      if (k >= 0) v.geoms.splice(k, 1);
    }
  }
  v.glass = null; v.glassBroken = 0;
}
export const brokenPanes = (v) => (v && v.glass ? v.glass.panes.filter((p) => p.broken).length : 0);
