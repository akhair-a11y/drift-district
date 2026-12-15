// stage 15.3: more Ayan Autos customization, built on the existing garage (paint, rims, neon, engine, brakes, nitro).
//   paint finish   STOCK, GLOSS, METALLIC, MATTE (a satin vinyl wrap; the wear of damage-look.js works from the chosen finish)
//   rims, neon     more colours (RIMS, NEONS)
//   window tint    STOCK, LIGHT, DARK, LIMO (shared tinted glass copies, see damage-look.js)
//   spoiler        NONE, LIP, WING, GT WING, on sports cars only; sits on the car's own rear deck (found by a ray)
//   handling       STOCK..L3: a little more grip and steering, bounded like engine and brakes
// The look travels online as one packed number (`lk` in the car snapshot), and your own car is saved in the
// browser (localStorage "dd_car"), like the settings and your character. Races use their own handling model
// (29-race-physics.js), so engine, brakes and handling upgrades never change a race, as before.
import * as THREE from "three";
import { applyMods, darkTrim, ownCar, setNeon } from "./04-vehicles.js";
import { paintBase, setGlassTint, setPaintBase } from "./damage-look.js";

export const FINISHES = ["STOCK", "GLOSS", "METALLIC", "MATTE"];
const FINISH = [null,
  { r: 0.16, m: 0.25, cc: 1, ccr: 0.03 },    // gloss: deep wet shine
  { r: 0.3, m: 0.9, cc: 1, ccr: 0.1 },       // metallic: flake, bright highlights
  { r: 0.46, m: 0.1, cc: 0.35, ccr: 0.4 },    // matte (R18): a satin vinyl wrap, a soft sheen under a soft, thin clear coat
];
export const RIMS = [0xb9bdc6, 0x1a1a1e, 0xd4a537, 0x2ee6d0, 0xc81e1e, 0xf2f2f0, 0x4a4f57, 0x8c5a2b, 0x2f6fe0, 0xff4fd8, 0x9cff3a];
export const NEONS = [null, 0xff3fd2, 0x2ee6d0, 0x3a7bff, 0x7cff3a, 0xffb020, 0xff2a2a, 0x9a4dff, 0xf4f4ff, 0xff7a1a, 0x5ff2ff];
export const TINTS = ["STOCK", "LIGHT", "DARK", "LIMO"];
export const SPOILERS = ["NONE", "LIP", "WING", "GT WING"];
const GLOW_RIMS = new Set([0x2ee6d0, 0x9cff3a, 0xff4fd8]);

export function styleOf(v) {
  const m = v.mods || {};
  return { finish: m.finish | 0, rim: m.rim ?? RIMS[0], neon: m.neon ?? null, tint: m.tint | 0, spoiler: m.spoiler | 0, handling: m.handling | 0 };
}
// sports cars only: your own car and the fast traffic designs (not bikes, helis, tanks or service vehicles)
export function canSpoiler(v) {
  if (!v || v.isBike || v.isHeli || v.isTank || ["police", "ems", "fire", "heli", "tank"].includes(v.kind)) return false;
  if (v === ownCar || v.kind === "own") return true;
  const s = v.baseSpec || v.spec || {};
  return (s.maxSpd || 0) >= 65 && (s.mass || 1) < 1.3;
}

/* ---------- paint finish ---------- */
export function setFinish(v, f) {
  f = Math.max(0, Math.min(FINISHES.length - 1, f | 0));
  if (!v.styleStock) v.styleStock = paintBase(v);   // the car's own paint, before any finish
  setPaintBase(v, FINISH[f] || v.styleStock);
  v.mods.finish = f;
}
/* ---------- rims, neon, tint ---------- */
export function setRim(v, c) {
  v.mods.rim = c;
  if (v.hubMat) { v.hubMat.color.setHex(c); v.hubMat.emissive.setHex(GLOW_RIMS.has(c) ? new THREE.Color(c).multiplyScalar(0.3).getHex() : 0x000000); }
}
export function setTint(v, level) { setGlassTint(v, level); v.mods.tint = v.tint; }

/* ---------- spoilers ---------- */
const DOWN = new THREE.Vector3(0, -1, 0);
// the rear deck in the car's own frame: the highest point of the solid body over the last 0.7 m of its length
// a car's own built-in wing (the Ayan GT's ducktail and its two struts): dark trim pieces high on the tail.
// Fitting a spoiler hides them so the two don't overlap; STOCK shows them again.
function stockWing(v) {
  if (v._stockWing) return v._stockWing;
  const out = [];
  if (v.body) for (const o of v.body.children) {
    if (o.isMesh && o.material === darkTrim && o.position.y > 0.8 && o.position.z < -1.6) out.push(o);
  }
  return (v._stockWing = out);
}
export function rearDeck(v) {
  const g = v.group, pos = g.position.clone(), rot = g.rotation.clone();
  g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); g.updateMatrixWorld(true);
  const meshes = [];
  const stock = stockWing(v);
  (v.body || g).traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.visible || o.name === "spoiler" || stock.includes(o)) return;
    if ([].concat(o.material).some((m) => !m || m.transparent)) return;
    meshes.push(o);
  });
  const box = new THREE.Box3(), all = new THREE.Box3();
  for (const o of meshes) box.expandByObject(o);
  g.traverse((o) => {   // the roof: the highest solid part of the whole car (the cabin can sit outside v.body)
    if (o.isMesh && !o.isInstancedMesh && o.visible && o.name !== "spoiler" && [].concat(o.material).some((m) => m && !m.transparent)) all.expandByObject(o);
  });
  let deck = null;
  if (!box.isEmpty()) {
    const rc = new THREE.Raycaster(); rc.far = 20;
    for (let z = box.min.z + 0.12; z <= box.min.z + 0.7; z += 0.05) {
      rc.set(new THREE.Vector3(0, box.max.y + 2, z), DOWN);
      const hit = rc.intersectObjects(meshes, false)[0];
      if (hit && (!deck || hit.point.y > deck.y + 0.01)) deck = { y: hit.point.y, z };
    }
  }
  g.position.copy(pos); g.rotation.copy(rot); g.updateMatrixWorld(true);
  if (!deck) return null;
  return { y: deck.y, z: deck.z, w: box.max.x - box.min.x, top: Math.max(box.max.y, all.max.y), rear: box.min.z };
}
function box(w, h, d, mat, x, y, z, geoms) {
  const geo = new THREE.BoxGeometry(w, h, d); geoms.push(geo);
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true;
  return m;
}
export function setSpoiler(v, kind) {
  kind = Math.max(0, Math.min(SPOILERS.length - 1, kind | 0));
  if (!canSpoiler(v)) kind = 0;
  if (v.spoiler) {   // take the old one off and free its shapes
    v.group.remove(v.spoiler);
    for (const geo of v.spoiler.userData.geoms) { geo.dispose(); const i = v.geoms.indexOf(geo); if (i >= 0) v.geoms.splice(i, 1); }
    v.spoiler = null;
  }
  v.mods.spoiler = kind;
  for (const o of stockWing(v)) o.visible = !kind;
  if (!kind) return null;
  const d = rearDeck(v);
  if (!d) { v.mods.spoiler = 0; for (const o of stockWing(v)) o.visible = true; return null; }
  const geoms = [], s = new THREE.Group(), w = Math.min(d.w, 2.2);
  s.name = "spoiler"; s.userData.geoms = geoms; s.userData.deck = d;
  const z = d.z + 0.05;
  if (kind === 1) {   // lip: a short raised edge along the boot lid, in the body colour
    const lip = box(w * 0.78, 0.05, 0.16, v.paint, 0, d.y + 0.03, z, geoms);
    lip.rotation.x = -0.22; s.add(lip);
  } else {            // wing: a blade on two struts with end plates; the GT wing stands taller and wider
    const tall = kind === 3, h = tall ? 0.36 : 0.2, bw = w * (tall ? 0.96 : 0.84), y = d.y + h;
    for (const sx of [-1, 1]) s.add(box(0.05, h, 0.1, darkTrim, sx * bw * 0.32, d.y + h / 2, z, geoms));
    const blade = box(bw, 0.035, tall ? 0.34 : 0.26, kind === 3 ? darkTrim : v.paint, 0, y + 0.02, z - 0.03, geoms);
    blade.rotation.x = 0.12; s.add(blade);
    for (const sx of [-1, 1]) s.add(box(0.025, tall ? 0.16 : 0.1, tall ? 0.38 : 0.28, darkTrim, sx * bw / 2, y + 0.03, z - 0.03, geoms));
  }
  v.geoms.push(...geoms);
  v.group.add(s);
  v.spoiler = s;
  return s;
}

/* ---------- handling upgrade (bounded, on top of applyMods' engine and brakes) ---------- */
export function applyStyleMods(v) {
  applyMods(v);
  const l = Math.max(0, Math.min(3, v.mods.handling | 0));
  if (l) Object.assign(v.spec, { grip: v.spec.grip * (1 + 0.05 * l), steer: v.spec.steer * (1 + 0.03 * l) });
}
export function setHandling(v, l) { v.mods.handling = Math.max(0, Math.min(3, l | 0)); applyStyleMods(v); }

/* ---------- online: the look as one number ---------- */
export function packLook(v) {
  const s = styleOf(v), ri = RIMS.indexOf(s.rim), ni = NEONS.indexOf(s.neon);
  return (s.finish & 3) | ((ri < 0 ? 0 : ri) << 2) | ((ni < 0 ? 0 : ni) << 6) | ((s.tint & 3) << 10) | ((s.spoiler & 3) << 12);
}
export function unpackLook(n) {
  n = n | 0;
  return { finish: n & 3, rim: RIMS[(n >> 2) & 15] ?? RIMS[0], neon: NEONS[(n >> 6) & 15] ?? null, tint: (n >> 10) & 3, spoiler: (n >> 12) & 3 };
}
// applies only what changed, so calling it with every snapshot costs nothing
export function applyLook(v, n) {
  if (n == null || v.lookN === n) return;
  const L = unpackLook(n), was = v.lookN == null ? null : unpackLook(v.lookN);
  v.lookN = n;
  if (!was || was.finish !== L.finish) setFinish(v, L.finish);
  if (!was || was.rim !== L.rim) setRim(v, L.rim);
  if (!was || was.neon !== L.neon) setNeon(v, L.neon);
  if (!was || was.tint !== L.tint) setTint(v, L.tint);
  if (!was || was.spoiler !== L.spoiler) setSpoiler(v, L.spoiler);
}

/* ---------- saving your own car ---------- */
const KEY = "dd_car";
function store() { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (e) { return null; } }
export function saveCar(v) {
  const ls = store(); if (!ls || v !== ownCar) return;
  const m = v.mods;
  try { ls.setItem(KEY, JSON.stringify({ col: v.col, look: packLook(v), engine: m.engine | 0, brakes: m.brakes | 0, handling: m.handling | 0, nitro: !!m.nitro })); } catch (e) { /* full or blocked */ }
}
export function loadCar(v) {
  const ls = store(); if (!ls || !v) return false;
  let d = null;
  try { d = JSON.parse(ls.getItem(KEY) || "null"); } catch (e) { d = null; }
  if (!d || typeof d !== "object") return false;
  if (typeof d.col === "number" && isFinite(d.col)) { v.col = d.col; v.baseCol.setHex(d.col); v.paint.color.setHex(d.col); }
  const lvl = (x) => Math.max(0, Math.min(3, x | 0));
  v.mods.engine = lvl(d.engine); v.mods.brakes = lvl(d.brakes); v.mods.handling = lvl(d.handling); v.mods.nitro = !!d.nitro;
  applyStyleMods(v);
  if (typeof d.look === "number") applyLook(v, d.look);
  return true;
}
