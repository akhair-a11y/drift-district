// R20 (Sir): the TACTICAL BELT. A belt round the waist that holds 5 grenades at the back on the right and a knife in
// a sheath at the back on the left (the non-dominant side). Taken free at the weapons store; the grenades leave the
// belt one by one as you throw them (grenades.js) and the store fills it again.
//  - fitted to the body it's on, like the holsters (holsters.js): when the body changes (model, build, clothes) the
//    body's outline round the waist is measured in the hips' space, the belt follows that outline 8 mm off the
//    skin or clothes, and the grenade pouches and the sheath sit just outside it. Every body: classic, new, BASE
//    (him and her, every build).
//  - the belt, pouches, grenades and sheath are NOT marked noFit, so the carried long guns (holsters.js) are placed
//    over them and never sink into them; the right thigh holster hangs from the thigh below the belt.
//  - the grenade on each pouch is the CC0 grenade model (models/grenade.js); the knife the CC0 knife (knife.js).
// Rig names: +x in the hips' space is the character's left, +z the front. Angles here: 0 front, +90 left.
import * as THREE from "three";
import { GRENADE_BOTTOM, GRENADE_PARTS } from "./models/grenade.js";
import { KNIFE_PARTS } from "./models/knife.js";
import { POUCH } from "./models/tac-belt.js";
import { eachBodyPointForCheck } from "./holsters.js";

export const BELT = {
  name: "TACTICAL BELT", cap: 5, y: 0.035, w: 0.048, thick: 0.011, gap: 0.008,
  // grenade pouches at the back on the right (degrees, 0 = front, +90 = the left side)
  nadeA: [-112, -130, -148, -166, 176],
  sheathA: 142,                              // the knife sheath at the back on the left
};
const D2R = Math.PI / 180, BINS = 72;

/* ---------------- shared meshes ---------------- */
// the belt's webbing, the grenade pouches and the knife sheath are cut from Mindfront's Tactical Vest for MakeHuman
// (CC BY 4.0, models/tac-belt.js, texture public/gear/tac-vest.webp); the grenade and the knife are Kenney's (CC0).
// The texture loads in the browser only; the checks run without it.
const IS_NODE = typeof process !== "undefined" && !!(process.versions && process.versions.node);
const b64 = (s, T) => { const bin = typeof atob === "function" ? atob(s) : Buffer.from(s, "base64").toString("binary"); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
function packed(list) {
  return list.map((p) => {
    const g = new THREE.BufferGeometry();
    const P = b64(p.pos, Int16Array), N = b64(p.nrm, Int8Array), I = b64(p.idx, Uint16Array);
    const pos = new Float32Array(P.length), nrm = new Float32Array(N.length);
    for (let i = 0; i < P.length; i++) pos[i] = P[i] / 1e5;
    for (let i = 0; i < N.length; i++) nrm[i] = N[i] / 127;
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(I), 1));
    g.computeBoundingSphere();
    return { name: p.name, g, m: new THREE.MeshStandardMaterial({ color: p.color, roughness: p.rough, metalness: p.metal }) };
  });
}
// a pouch from the vest's mag pouch, scaled to (w, h, d): top at y 0, back at z 0, centred on x
function pouchGeo(w, h, d) {
  const V = POUCH.v, n = V.length / 5, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const sx = w / POUCH.w, sy = h / POUCH.h, sz = d / POUCH.d;
  for (let i = 0; i < n; i++) {
    pos[i * 3] = V[i * 5] * sx; pos[i * 3 + 1] = V[i * 5 + 1] * sy; pos[i * 3 + 2] = V[i * 5 + 2] * sz;
    uv[i * 2] = V[i * 5 + 3]; uv[i * 2 + 1] = V[i * 5 + 4];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(POUCH.i); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}
let K = null;
export function beltKit() {
  if (K) return K;
  let map = null;
  if (!IS_NODE) {
    const base = (import.meta.env && import.meta.env.BASE_URL) || "/";
    map = new THREE.TextureLoader().load(base + "gear/tac-vest.webp");
    map.encoding = THREE.sRGBEncoding; map.anisotropy = 4;
  }
  // no texture (checks): the vest's coyote nylon as a plain colour
  const vest = new THREE.MeshStandardMaterial({ color: map ? 0xffffff : 0x6b6248, map, roughness: 0.9, side: THREE.DoubleSide });
  K = {
    vest, parts: packed(GRENADE_PARTS), knife: packed(KNIFE_PARTS),
    pouch: pouchGeo(POUCH_W, POUCH_H, POUCH_D),
    sheath: pouchGeo(SHEATH_W, SHEATH_H, SHEATH_D),
  };
  return K;
}
const POUCH_W = 0.08, POUCH_H = 0.11, POUCH_D = 0.08, POUCH_GAP = 0.003;
const SHEATH_W = 0.05, SHEATH_H = 0.2, SHEATH_D = 0.028;
// gear is only drawn: never hit by the world's rays (line of sight, bullets, the camera), even while hidden
const noRay = () => {};
export function noRays(o) { o.traverse((c) => { c.raycast = noRay; }); return o; }
// a grenade (the CC0 model), +y up, origin at the body's middle
export function grenadeMesh() {
  const k = beltKit(), g = new THREE.Group();
  for (const p of k.parts) {
    const m = new THREE.Mesh(p.g, p.m); m.castShadow = true;
    if (p.name === "gold") m.userData.pin = true;   // the pull ring and pin
    if (p.name === "grey") m.userData.lever = true; // the spoon
    g.add(m);
  }
  return noRays(g);
}
// the knife (the CC0 model): +y along the blade, origin where the grip meets the guard, the blade flat in x-y
export function knifeMesh() {
  const k = beltKit(), g = new THREE.Group();
  for (const p of k.knife) { const m = new THREE.Mesh(p.g, p.m); m.castShadow = true; g.add(m); }
  g.name = "knife";
  return noRays(g);
}

/* ---------------- measuring the waist ---------------- */
const _inv = new THREE.Matrix4(), _l = new THREE.Vector3();
// the body's outline round the waist, in the hips' space: per 5 degree bin the farthest point from the middle,
// at belt height (band) and over the hips and the tops of the thighs below it (wide: for the pouches and the sheath)
export function measureWaist(rig) {
  rig.g.updateMatrixWorld(true);
  _inv.copy(rig.hips.matrixWorld).invert();
  const yb = BELT.y, pts = [];
  let z0 = 9, z1 = -9;
  eachBodyPointForCheck(rig, (p) => {
    _l.copy(p).applyMatrix4(_inv);
    if (_l.y < yb - 0.13 || _l.y > yb + 0.045 || Math.abs(_l.x) > 0.42) return;
    pts.push(_l.x, _l.y, _l.z);
    if (Math.abs(_l.y - yb) < 0.03 && Math.abs(_l.x) < 0.06) { z0 = Math.min(z0, _l.z); z1 = Math.max(z1, _l.z); }
  });
  const cz = z0 < z1 ? (z0 + z1) / 2 : 0;
  const band = new Float32Array(BINS), wide = new Float32Array(BINS);
  for (let i = 0; i < pts.length; i += 3) {
    const x = pts[i], y = pts[i + 1], z = pts[i + 2] - cz;
    const a = Math.atan2(x, z), r = Math.hypot(x, z), b = ((Math.round(a / (2 * Math.PI) * BINS) % BINS) + BINS) % BINS;
    if (Math.abs(y - yb) < BELT.w / 2 + 0.006) band[b] = Math.max(band[b], r);
    wide[b] = Math.max(wide[b], r);
  }
  // fill empty bins and keep the outline convex-ish (each bin at least its neighbours' minus a little)
  const fix = (A, fallback) => {
    for (let i = 0; i < BINS; i++) if (!A[i]) { let s = 0, n = 0; for (let k = 1; k < 6; k++) for (const j of [i - k, i + k]) { const v = A[(j + BINS) % BINS]; if (v) { s += v; n++; } } A[i] = n ? s / n : fallback; }
    const B = Float32Array.from(A);
    for (let i = 0; i < BINS; i++) A[i] = Math.max(B[i], B[(i + 1) % BINS] - 0.004, B[(i + BINS - 1) % BINS] - 0.004);
  };
  fix(band, 0.14); fix(wide, 0.16);
  for (let i = 0; i < BINS; i++) wide[i] = Math.max(wide[i], band[i]);
  return { cz, band, wide };
}
export function radiusAt(A, deg) {
  const f = ((deg * D2R) / (2 * Math.PI)) * BINS, i0 = Math.floor(f), t = f - i0;
  const a = A[((i0 % BINS) + BINS) % BINS], b = A[(((i0 + 1) % BINS) + BINS) % BINS];
  return a + (b - a) * t;
}

/* ---------------- building the belt ---------------- */
// the belt: a strip of the vest's MOLLE webbing (a tan-black-tan row off its back panel) wrapped round the waist
// outline, BELT.gap off the body, BELT.thick thick. The texture strip repeats every TILE metres along the belt.
const STRIP = { u0: 0.254, u1: 0.742, v0: 0.707, v1: 0.766 }, TILE = 0.45;
function beltGeo(W) {
  const N = 288, ring = [];
  let L = 0;
  for (let i = 0; i <= N; i++) {
    const deg = (i / N) * 360, a = deg * D2R, r = radiusAt(W.band, deg) + BELT.gap;
    const p = [Math.sin(a), Math.cos(a), r];
    if (i) { const q = ring[i - 1]; L += Math.hypot(p[0] * r - q[0] * q[2], p[1] * r - q[1] * q[2]); }
    p.push(L); ring.push(p);
  }
  const tiles = Math.max(1, Math.round(L / TILE)), tl = L / tiles;
  const pos = [], uv = [], idx = [], y0 = BELT.y - BELT.w / 2, y1 = BELT.y + BELT.w / 2;
  // faces: outer (r + thick), inner (r), top and bottom edges; each tile its own vertices so the strip repeats
  const faces = [[1, y0, 1, y1, 1, 0], [0, y1, 0, y0, 0, 0], [0, y1, 1, y1, 0.08, 1], [1, y0, 0, y0, 0.08, 1]];
  for (const [ra, ya, rb, yb, vw, edge] of faces) {
    for (let t = 0; t < tiles; t++) {
      const base = pos.length / 3;
      let n = 0;
      for (let i = 0; i <= N; i++) {
        const p = ring[i], s = (p[3] - t * tl) / tl;
        if (s < -0.02 || s > 1.02) continue;
        const sc = Math.max(0, Math.min(1, s)), u = STRIP.u0 + (STRIP.u1 - STRIP.u0) * sc;
        for (const [rr, yy, vv] of [[ra, ya, 0], [rb, yb, 1]]) {
          const R = p[2] + rr * BELT.thick;
          pos.push(p[0] * R, yy, W.cz + p[1] * R);
          const v = edge ? STRIP.v1 - 0.004 - vv * (STRIP.v1 - STRIP.v0) * vw : STRIP.v0 + (STRIP.v1 - STRIP.v0) * vv;
          uv.push(u, v);
        }
        if (n) { const A = base + (n - 1) * 2; idx.push(A, A + 2, A + 1, A + 1, A + 2, A + 3); }
        n++;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// the belt's outer face, walked round from `from` degrees toward the character's right (increasing past 180, into the negative angles):
// the angle where the arc length reaches each of `lens`
function walkBelt(W, from, lens) {
  const out = [], step = 0.5, R = (d) => Math.max(radiusAt(W.band, d) + BELT.gap + BELT.thick, radiusAt(W.wide, d) + 0.004);
  let L = 0, d = from, k = 0, px = Math.sin(d * D2R) * R(d), pz = Math.cos(d * D2R) * R(d);
  while (k < lens.length && d < from + 330) {
    d += step;
    const x = Math.sin(d * D2R) * R(d), z = Math.cos(d * D2R) * R(d);
    L += Math.hypot(x - px, z - pz); px = x; pz = z;
    while (k < lens.length && L >= lens[k]) { out.push(d); k++; }
  }
  while (out.length < lens.length) out.push(d);
  return out.map((x) => (x > 180 ? x - 360 : x));
}
// where pouch k sits (hips' space): its angle round the body and the point on the belt's outer face
function spot(W, deg, out) {
  const a = deg * D2R, r = Math.max(radiusAt(W.band, deg) + BELT.gap + BELT.thick, radiusAt(W.wide, deg) + 0.004);
  return out.set(Math.sin(a) * r, BELT.y + BELT.w / 2, W.cz + Math.cos(a) * r);
}
function build(V, W, knife) {
  const k = beltKit();
  for (const o of V.g.children.slice()) { V.g.remove(o); if (o.name === "tac-belt") o.geometry.dispose(); }
  const belt = new THREE.Mesh(beltGeo(W), k.vest); belt.castShadow = true; belt.name = "tac-belt"; V.g.add(belt);
  // the grenade pouches side by side from the spine round the right hip
  const lens = BELT.nadeA.map((_, i) => POUCH_W / 2 + i * (POUCH_W + POUCH_GAP) + 0.012);
  V.angles = walkBelt(W, 180, lens);
  V.nades = [];
  const sp = new THREE.Vector3();
  V.angles.forEach((deg, i) => {
    spot(W, deg, sp);
    const holder = new THREE.Group();
    holder.position.copy(sp); holder.rotation.y = deg * D2R;   // its +z points out from the body
    const pouch = new THREE.Mesh(k.pouch, k.vest); pouch.castShadow = true; holder.add(pouch);
    // the grenade stands in the open pouch, its fuse, spoon and ring above the top
    const gm = grenadeMesh(); gm.rotation.y = Math.PI;   // the spoon outward
    gm.position.set(0, -POUCH_H + 0.006 - GRENADE_BOTTOM, POUCH_D * 0.5); holder.add(gm);
    V.g.add(holder);
    V.nades.push({ holder, gm, pouch });
  });
  // the knife sheath at the back on the left, hanging from the belt, its top leaning back toward the spine so the
  // left hand reaches the grip
  const sh = new THREE.Group(); spot(W, BELT.sheathA, sp); sh.position.copy(sp); sh.rotation.y = BELT.sheathA * D2R;
  const tilt = new THREE.Group(); tilt.rotation.z = -0.3; sh.add(tilt);
  const sm = new THREE.Mesh(k.sheath, k.vest); sm.castShadow = true; sm.position.y = 0.02; tilt.add(sm);
  V.g.add(sh);
  V.sheath = sh;
  // the knife's grip comes out of the sheath's mouth, blade down
  V.knifeSlot = new THREE.Group(); V.knifeSlot.position.set(0, 0.02, SHEATH_D * 0.5); V.knifeSlot.rotation.z = Math.PI; tilt.add(V.knifeSlot);
  if (knife) V.knifeSlot.add(knife);
}
function fitKey(rig) {
  let k = rig.mode || "";
  rig.g.traverse((o) => {
    if (o.isMesh && o.visible && !o.userData.tacBelt && o.geometry) {
      k += "|" + o.geometry.uuid;
      if (o.morphTargetInfluences) for (const f of o.morphTargetInfluences) k += "," + f.toFixed(2);
    }
  });
  return k;
}
// every frame: the belt on this rig, showing `n` grenades (0..5), with or without the knife in its sheath.
// on false: no belt. inHand: a grenade taken off (it stays hidden from its pouch while it's in the hand).
export function updateBelt(rig, on, n, opts = {}) {
  let V = rig.tacBelt;
  if (!on) { if (V) V.g.visible = false; return null; }
  if (!V) {
    V = rig.tacBelt = { g: new THREE.Group(), key: "", t: 0, W: null, nades: [], knife: null };
    V.g.name = "tac-belt-group"; V.g.userData.tacBelt = true;
    rig.hips.add(V.g);
  }
  V.g.visible = true;
  V.t -= opts.dt || 0;
  if (V.t <= 0 || !V.W) {
    V.t = 0.5;
    V.g.visible = false;   // (not measured as body)
    const key = fitKey(rig);
    if (key !== V.key) { V.key = key; V.W = measureWaist(rig); build(V, V.W, knifeMesh()); noRays(V.g); V.gen = (V.gen || 0) + 1; }
    V.g.visible = true;
  }
  V.g.traverse((o) => { o.userData.tacBelt = true; });
  const shown = Math.max(0, Math.min(BELT.cap, n | 0));
  V.nades.forEach((s, i) => { s.holder.visible = i < shown; s.gm.visible = i < shown; });
  if (V.knifeSlot) V.knifeSlot.visible = opts.knife !== false;
  return V;
}
// world position of a pouch's grenade (the hand reaches here); k = which pouch (0..4)
export function pouchWorld(rig, k, out) {
  const V = rig.tacBelt;
  if (!V || !V.nades[k]) return null;
  V.nades[k].holder.updateWorldMatrix(true, false);
  return out.setFromMatrixPosition(V.nades[k].holder.matrixWorld);
}
export function sheathWorld(rig, out) {
  const V = rig.tacBelt;
  if (!V || !V.knifeSlot) return null;
  V.knifeSlot.updateWorldMatrix(true, false);
  return out.setFromMatrixPosition(V.knifeSlot.matrixWorld);
}
