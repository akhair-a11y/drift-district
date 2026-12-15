// R15: the gun models (CC0: Quaternius "50 Low Poly Guns", Kenney "Weapon Pack"; assets/models/CREDITS-weapons.md),
// packed by tools/guns/pack-guns.mjs into models/guns.js. Gun space as 18-combat-core buildWeapon always used:
// barrel toward local -y, top toward +z, origin where the gun hand holds the grip.
//  - gunGeoms(id): the decoded parts (geometry + colour + metal/rough + wood/warhead flags), decoded once
//  - buildGunModel(id, mat, wood, own): a fresh group (geometries cloned, so callers may dispose them). With own=true
//    every part gets its own colour (the gun in hand, on the body, a friend's); otherwise metal parts take `mat` and
//    wood parts `wood` (the gun shop merges them into its room, pickups glow in one colour)
//  - GUN_INFO[id]: { len, sup, tip }: where the support hand goes and the muzzle, in gun space
import * as THREE from "three";
import GUNS from "./models/guns.js";

export const GUN_IDS = Object.keys(GUNS);
export const GUN_INFO = Object.fromEntries(GUN_IDS.map((id) => [id, { len: GUNS[id].len, sup: GUNS[id].sup, tip: GUNS[id].tip }]));
export const hasGunModel = (id) => !!GUNS[id];

function b64(s) {
  if (typeof atob === "function") { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  return new Uint8Array(Buffer.from(s, "base64"));
}
const cache = {};
export function gunGeoms(id) {
  if (cache[id]) return cache[id];
  const G = GUNS[id];
  if (!G) return null;
  cache[id] = G.parts.map((p) => {
    const u = b64(p.b64), dv = new DataView(u.buffer, u.byteOffset, u.byteLength), n = p.nv;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
    let o = 0;
    for (let k = 0; k < n * 3; k++, o += 2) pos[k] = dv.getInt16(o, true) / 10000;
    for (let k = 0; k < n * 3; k++, o += 1) nrm[k] = dv.getInt8(o) / 127;
    if (o % 2) o++;
    const idx = new Uint16Array(p.ni);
    for (let k = 0; k < p.ni; k++, o += 2) idx[k] = dv.getUint16(o, true);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return { geo: g, c: p.c, metal: p.metal, rough: p.rough, wood: !!p.wood, warhead: !!p.warhead };
  });
  return cache[id];
}
const mats = new Map();
function partMat(p) {
  const k = p.c + ":" + p.metal + ":" + p.rough;
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: p.c, metalness: p.metal, roughness: p.rough }));
  return mats.get(k);
}
// a new group for gun `id`, or null if there's no model for it
export function buildGunModel(id, mat, wood, own) {
  const parts = gunGeoms(id);
  if (!parts) return null;
  const g = new THREE.Group();
  let warhead = null;
  for (const p of parts) {
    const m = new THREE.Mesh(p.geo.clone(), own ? partMat(p) : p.wood ? wood : mat);
    if (p.warhead) { if (!warhead) { warhead = new THREE.Group(); g.add(warhead); } warhead.add(m); }
    else g.add(m);
  }
  if (warhead) g.userData.warhead = warhead;
  const t = GUNS[id].tip, muzzle = new THREE.Object3D();
  muzzle.position.set(t[0], t[1], t[2]);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.userData.gunId = id;
  return g;
}
