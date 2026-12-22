// R15 (Sir): guns carried on the body instead of a weapon wheel. "2 holsters for both legs for handguns and 2 big guns
// can be carried at a time one hung from the shoulder the other across the body". Feel after the westerns (RDR2 as a
// reference only; every model and motion here is the game's own).
//  - four places: a holster on each thigh (pistol, revolver, SMG: the one-handed guns), a long gun slung muzzle-up off
//    the right shoulder and one across the back (rifle, shotgun, sniper rifle, rocket launcher). Fists are always there;
//    the bat isn't a gun and doesn't take a place.
//  - what you carry: the first two of each kind you have; a gun you pick up or take when that kind is full takes the
//    place of the one you aren't holding, which you leave behind.
//  - the holsters, straps and guns are fitted to the body they're on: every frame half a second apart the visible body
//    meshes (old or new parts, or a skinned BASE body, with its clothes) are measured round the thighs and across the
//    back, so nothing sinks into a fat build or floats off a skinny one.
//  - swapping is a motion, not a cut: the gun hand puts the old gun back where it lives and takes the new one from its
//    place. The left thigh's gun is drawn by the left hand and passed across to the gun hand in front of the chest.
//    At the moment a gun changes hands or goes into its place, the gun in the hand and the one in the place are in the
//    same spot, turned the same way, so nothing jumps.
// Rig names: the gun hand is rig.armL / foreL (on -x, the character's right); rig.legL is the right thigh.
import * as THREE from "three";
// three r128 has no BufferAttribute.getComponent: read a skin index / weight by its component
const GET = ["getX", "getY", "getZ", "getW"];
const comp = (a, i, k) => a[GET[k]](i);
import { WEAPONS, WI, buildWeapon, gunMat, woodMat } from "./18-combat-core.js";
import { reachArm } from "./gun-hold.js";
import { placeGun } from "./grip-hands.js";
import { isOneHanded } from "./handed.js";

export const SLOTS = ["holR", "holL", "sling", "back"];
export const SLOT_NAME = { holR: "RIGHT HOLSTER", holL: "LEFT HOLSTER", sling: "SHOULDER", back: "ACROSS THE BACK" };
const JOINT = { holR: "legL", holL: "legR", sling: "hips", back: "hips" };
const HAND = 0.25;
const ORDER = ["holR", "holL", "back", "sling"];   // placing order: the shoulder gun goes over the one across the back   // the hand's grip point on the forearm (where 18-combat-core hangs the gun)

export function slotKind(id) {
  const w = WEAPONS[WI[id]];
  if (!w || w.melee || id === "fists") return null;
  return isOneHanded(w) ? "hol" : "long";
}
const PLACES = { hol: ["holR", "holL"], long: ["sling", "back"] };
// online: where you carry what, as weapon numbers (-1: empty) in SLOTS order, and back again for a friend's body
export function carryNet(C) { return C ? SLOTS.map((s) => (C[s] && WI[C[s]] != null ? WI[C[s]] : -1)) : 0; }
export function carryFromNet(a, out = {}) {
  SLOTS.forEach((s, i) => { const w = Array.isArray(a) && WEAPONS[a[i]]; out[s] = w && !w.melee && w.id !== "fists" ? w.id : null; });
  return out;
}
export function loadout(pl) {
  if (!pl.carry) pl.carry = { holR: null, holL: null, sling: null, back: null, seen: null };
  return pl.carry;
}
export function slotOf(C, id) { for (const s of SLOTS) if (C[s] === id) return s; return null; }

// keep what you carry to two of each kind. The gun in your hand always has its place (taking the place of the one of
// its kind you used least lately); a gun you get fills a free place. The others you own stay put away (not carried):
// pick one up again, or take it at the gun shop, and it comes out in place of one you carry. Returns the slot a gun
// newly took, if any (for a message).
export function syncLoadout(pl, held, now = 0) {
  const C = loadout(pl), first = !C.seen;
  if (first) { C.seen = {}; C.used = {}; }
  let took = null;
  for (const s of SLOTS) if (C[s] && !(pl.inv[C[s]] && pl.inv[C[s]].owned)) C[s] = null;
  const put = (id, evict) => {
    const P = PLACES[slotKind(id)];
    let s = P.find((p) => !C[p]);
    if (!s && evict) s = (C.used[P[0]] || 0) <= (C.used[P[1]] || 0) ? P[0] : P[1];
    if (s) { C[s] = id; C.used[s] = now; took = s; }
  };
  if (held && slotKind(held) && pl.inv[held] && pl.inv[held].owned) {
    const s = slotOf(C, held);
    if (s) C.used[s] = now; else put(held, true);
  }
  for (const w of WEAPONS) {
    const id = w.id, inv = pl.inv[id];
    if (!slotKind(id) || !inv) continue;
    const own = !!inv.owned, was = !!C.seen[id];
    C.seen[id] = own;
    if (own && (!was || first) && !slotOf(C, id)) put(id, false);
  }
  return took;
}
// what the number keys and Q go through: fists, the two holsters, the two long guns (R15.7: the bat and the axe are
// held only, never carried: you get them off the street or the store and drop them to use anything else)
export function carryOrder(pl) {
  const C = loadout(pl), out = [WI.fists];
  for (const s of SLOTS) if (C[s] != null) out.push(WI[C[s]]);
  return out;
}
export function slotKey(pl, n) {   // number keys: 1 fists, 2 right holster, 3 left holster, 4 shoulder, 5 back
  const C = loadout(pl);
  if (n === 0) return WI.fists;
  if (n >= 1 && n <= 4) { const id = C[SLOTS[n - 1]]; return id ? WI[id] : -1; }
  return -1;
}

// ------------------------------------------------------------------------------------------------ materials, shapes
// R15.8 (minimalistic but detailed): the leather is real: ambientCG Leather022 (CC0) colour and normal maps, the
// buckles and rivets ambientCG Metal008 aged brass (CC0), packed by tools/leather/pack-leather.py into
// public/tex/weapons/ as grey detail the colours below tint back to the old browns (map mean 200 is 0.59 linear, so each
// colour is the old one / 0.59). Credits: assets/models/CREDITS-weapons.md. Headless (no document): plain colours, no maps.
const TILE = 0.15;   // metres of leather per texture tile: every strap, band and holster carries UVs in metres / TILE
let _T = null;
function texs() {
  if (_T !== null) return _T;
  if (typeof document === "undefined") return (_T = false);
  const base = (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.BASE_URL) || "/";
  const L = new THREE.TextureLoader();
  const ld = (f, srgb) => {
    const t = L.load(base + "tex/weapons/" + f);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    if (srgb) t.encoding = THREE.sRGBEncoding;
    return t;
  };
  return (_T = { col: ld("leather-col.webp", true), nor: ld("leather-nor.webp", false), brass: ld("brass-col.webp", true) });
}
let _M = null;
function mats() {
  if (_M) return _M;
  const T = texs(), lea = (color, plain, extra = {}) => new THREE.MeshStandardMaterial(T
    ? { color, map: T.col, normalMap: T.nor, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.6, metalness: 0.02, ...extra }
    : { color: plain, roughness: 0.62, metalness: 0.02, ...extra });
  _M = {
    leather: lea(0x7d4f30, 0x4a2f1c),                                       // the holster: worn mid brown
    dark: lea(0x48301e, 0x2a1c12),                                          // drop straps, welts
    strap: lea(0x624029, 0x3a2618, { side: THREE.DoubleSide }),             // belts and slings, a shade darker
    edge: new THREE.MeshStandardMaterial({ color: 0x1e140c, roughness: 0.55 }),   // burnished edges and welts
    stitch: new THREE.MeshStandardMaterial({ color: 0xcbb184, roughness: 0.85 }), // waxed linen thread
    buckle: new THREE.MeshStandardMaterial(T
      ? { color: 0xffd8ac, map: T.brass, roughness: 0.32, metalness: 0.9 }
      : { color: 0xab8366, roughness: 0.32, metalness: 0.9 }),            // Metal008's mean colour
  };
  return _M;
}
const _bb = {};
// R15.7 (Sir: "the holster is ultimately smaller"): the compact SMG rides in a short cup round its barrel only, held by
// a strap, not a sheath over the whole front of the gun. Where (gun y) the covered part starts, per gun:
const SHEATH_FROM = { smg: -0.104 };
function gunBox(id) {   // the gun's size in gun space (barrel -y, top +z, grip at the origin)
  if (_bb[id]) return _bb[id];
  const m = buildWeapon(WEAPONS[WI[id]], gunMat, woodMat);
  m.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(m), low = new THREE.Box3();
  // the part a holster covers: below the trigger
  m.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.y < (SHEATH_FROM[id] || -0.03)) low.expandByPoint(v); }
  });
  m.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  return (_bb[id] = { box, low, half: Math.max(-box.min.x, box.max.x) });
}
// a flat strap through points (in one space), w wide, lying on the surface whose outward side is `out(p)`; UVs in
// metres / TILE (u across, v along), so the grain runs along the strap. geo.userData.path: the centre line samples
// [point, tangent, across] for the stitching
function ribbon(pts, w, out) {
  const c = new THREE.CatmullRomCurve3(pts), n = Math.max(8, pts.length * 6), pos = [], uv = [], idx = [], path = [];
  const t = new THREE.Vector3(), s = new THREE.Vector3(), o = new THREE.Vector3(), prev = new THREE.Vector3();
  let along = 0;
  for (let i = 0; i <= n; i++) {
    const p = c.getPoint(i / n);
    if (i) along += p.distanceTo(prev);
    prev.copy(p);
    c.getTangent(i / n, t);
    out(p, o); s.crossVectors(t, o).normalize();
    path.push([p.clone(), t.clone(), s.clone(), along]);
    pos.push(p.x - s.x * w / 2, p.y - s.y * w / 2, p.z - s.z * w / 2, p.x + s.x * w / 2, p.y + s.y * w / 2, p.z + s.z * w / 2);
    uv.push(0, along / TILE, w / TILE, along / TILE);
    if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  g.userData.path = path;
  return g;
}
// a band round an ellipse (cx, cz, rx, rz) at height y, w tall (UVs: u round it, v across, metres / TILE)
function band(cx, cz, rx, rz, y, w) {
  const n = 28, pos = [], uv = [], idx = [];
  let along = 0, px = cx + rx, pz = cz;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, x = cx + Math.cos(a) * rx, z = cz + Math.sin(a) * rz;
    along += Math.hypot(x - px, z - pz); px = x; pz = z;
    pos.push(x, y - w / 2, z, x, y + w / 2, z);
    uv.push(along / TILE, 0, along / TILE, w / TILE);
    if (i < n) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// stitching: short dashes of thread (4 mm on, 3 mm off) along a path of samples [point, tangent, across, along], each
// dash `lat` across from the centre line and lifted `lift` along `out(p)`. One geometry for the whole run.
function stitches(path, lat, lift, out) {
  const pos = [], idx = [], c = new THREE.CatmullRomCurve3(path.map((q) => q[0]));
  const L = path[path.length - 1][3], ON = 0.004, OFF = 0.003, W = 0.0012;
  const p = new THREE.Vector3(), t = new THREE.Vector3(), o = new THREE.Vector3(), a = new THREE.Vector3(), q = new THREE.Vector3();
  const at = (d, outP) => {   // the sample at distance d along (piecewise between the samples)
    let i = 1; while (i < path.length - 1 && path[i][3] < d) i++;
    const A = path[i - 1], B = path[i], k = (d - A[3]) / Math.max(1e-6, B[3] - A[3]);
    outP.copy(A[0]).lerp(B[0], k); t.copy(A[1]).lerp(B[1], k).normalize(); a.copy(A[2]).lerp(B[2], k).normalize();
  };
  for (let d = 0.004; d + ON < L - 0.003; d += ON + OFF) {
    for (const e of [d, d + ON]) {
      at(e, p); out(p, o); q.copy(p).addScaledVector(a, lat).addScaledVector(o, lift);
      const side = new THREE.Vector3().crossVectors(t, o).normalize().multiplyScalar(W / 2);
      pos.push(q.x - side.x, q.y - side.y, q.z - side.z, q.x + side.x, q.y + side.y, q.z + side.z);
    }
    const b = pos.length / 3 - 4; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  }
  void c;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// samples round an ellipse at height y (for a band's stitching)
function ringPath(cx, cz, rx, rz, y) {
  const out = [], n = 56;
  let along = 0, prev = null;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, p = new THREE.Vector3(cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz);
    if (prev) along += p.distanceTo(prev);
    prev = p;
    out.push([p, new THREE.Vector3(-Math.sin(a) * rx, 0, Math.cos(a) * rz).normalize(), new THREE.Vector3(0, 1, 0), along]);
  }
  return out;
}
// a roller buckle: a brass frame round the strap with a centre bar and tongue, the strap's tail through a keeper.
// Built in its own space: x out of the strap, y across the strap (its width w), z along it.
function buckleGroup(w, M) {
  const g = new THREE.Group(), T = 0.0024, L = 0.022, H = w + 0.006;
  const box = (sx, sy, sz, x, y, z, m = M.buckle) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); b.castShadow = true; g.add(b); return b; };
  box(T, T, L, 0.003, H / 2, 0); box(T, T, L, 0.003, -H / 2, 0);              // the frame's long sides
  box(T, H + T, T, 0.003, 0, L / 2); box(T, H + T, T, 0.003, 0, -L / 2);      // its ends
  box(T * 0.9, H, T * 0.9, 0.003, 0, 0);                                       // the centre bar
  box(T * 0.7, T * 0.8, L * 0.55, 0.0045, 0, L * 0.2);                         // the tongue, through a hole
  box(0.0025, w, 0.03, 0.0024, 0, -L / 2 - 0.015, M.strap);                    // the strap's tail past the buckle
  box(0.0034, w + 0.004, 0.007, 0.004, 0, -L / 2 - 0.022, M.edge);             // its keeper loop
  return g;
}
function rivet(M, r = 0.0028) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), M.buckle);
  m.castShadow = true;
  return m;
}
// the holster: an open leather sheath round the gun below the trigger, in gun space
function sheathGeo(id) {
  const { low, half } = gunBox(id);
  const top = (SHEATH_FROM[id] || -0.03) + 0.015, bot = low.min.y - 0.012, len = top - bot;
  const zc = (low.min.z + low.max.z) / 2, rz = (low.max.z - low.min.z) / 2 + 0.008, rx = half + 0.007;
  const g = new THREE.CylinderGeometry(1, 0.86, 1, 14, 1, true);
  // UVs in metres / TILE: u round the holster, v down it
  const per = Math.PI * (3 * (rx + rz) - Math.sqrt((3 * rx + rz) * (rx + 3 * rz))), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * per / TILE, uv.getY(i) * len / TILE);
  g.scale(rx, len, rz); g.translate(0, (top + bot) / 2, zc);
  const cap = new THREE.CircleGeometry(1, 14); cap.rotateX(Math.PI / 2); cap.scale(rx * 0.86, 1, rz * 0.86); cap.translate(0, bot, zc);
  return [g, cap, { top, bot, len, zc, rz, rx }];
}
// the holster's details, in gun space: a burnished welt round the mouth, a seam of stitching down both faces along the
// front and back edges, a stitched mouth and brass rivets at the corners
function sheathDetail(D, M, parent) {
  const { top, bot, len, zc, rz, rx } = D;
  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.userData.noFit = true; parent.add(m); return m; };
  const welt = new THREE.CylinderGeometry(rx + 0.0016, rx + 0.0014, 0.007, 14, 1, true);
  welt.scale(1, 1, (rz + 0.0016) / (rx + 0.0016)); welt.translate(0, top - 0.0035, zc);
  add(welt, M.edge).material.side = THREE.DoubleSide;
  const rAt = (y) => 0.86 + 0.14 * (y - bot) / len;   // the taper
  for (const fx of [-1, 1]) for (const fz of [-1, 1]) {
    // a seam 6 mm in from the front / back edge, on each face
    const k = 1 - 0.006 / rz, path = [];
    let along = 0, prev = null;
    for (let i = 0; i <= 12; i++) {
      const y = top - 0.012 - (len - 0.02) * (i / 12), r = rAt(y);
      const p = new THREE.Vector3(fx * rx * r * Math.sqrt(1 - k * k), y, zc + fz * rz * r * k);
      if (prev) along += p.distanceTo(prev);
      prev = p;
      path.push([p, new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), along]);
    }
    add(stitches(path, 0, 0.0009, (q, o) => o.set(q.x / (rx * rx), 0, (q.z - zc) / (rz * rz)).normalize()), M.stitch);
    const rv = rivet(M); rv.userData.noFit = true; parent.add(rv);
    const p0 = path[0][0];
    rv.position.copy(p0).add(new THREE.Vector3(0, -0.004, 0));
    rv.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(p0.x / (rx * rx), 0, (p0.z - zc) / (rz * rz)).normalize());
  }
  // stitching round the mouth, under the welt
  const ring = ringPath(0, zc, rx * rAt(top - 0.012) + 0.0004, rz * rAt(top - 0.012) + 0.0004, top - 0.012);
  add(stitches(ring, 0, 0.0005, (q, o) => o.set(q.x, 0, q.z - zc).normalize()), M.stitch);
}

// ------------------------------------------------------------------------------------------------ fitting to the body
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _mi = new THREE.Matrix4(), _q = new THREE.Quaternion();
function isArmOrHead(rig, o) {
  for (let p = o; p; p = p.parent) {
    if (p === rig.armL || p === rig.armR || p === rig.headG) return true;
    if (p === rig.g) return false;
  }
  return /^base-(sh|el|neck)/.test(o.name || "");
}
function matVisible(m) { const a = Array.isArray(m) ? m : [m]; return a.some((x) => x && x.visible !== false && x.colorWrite !== false && !(x.transparent && x.opacity < 0.05)); }
function bodyMeshes(rig) {
  const out = [];
  const walk = (o) => {
    if (!o.visible || o.userData.noFit || o === rig.chutePack || o === rig.label || o === rig.headG) return;
    if (o.isMesh && matVisible(o.material) && o.geometry && o.geometry.attributes.position) out.push(o);
    for (const c of o.children) walk(c);
  };
  walk(rig.g);
  return out;
}
// what measureBody reads: the meshes eachBodyPoint walks (a rigid arm or head piece, like the fist that shows while a
// hand grips a car door or a gun, moves nothing under a holster, so showing or hiding it must not refit them: that
// refit, 10-20 ms with the holsters rebuilt, landed in the frame you opened a car door)
function fitKey(rig) {
  let k = rig.mode || "";
  for (const o of bodyMeshes(rig)) {
    if (!o.isSkinnedMesh && isArmOrHead(rig, o)) continue;
    k += "|" + o.geometry.uuid;
    if (o.morphTargetInfluences) for (const f of o.morphTargetInfluences) k += "," + f.toFixed(2);
  }
  return k;
}
// which leg a body part moves with ("legL" / "legR"), or "hips"
function ownerOf(rig, o) {
  for (let p = o; p; p = p.parent) {
    if (p === rig.shinL || p === rig.shinR) return "shin";   // below the knee: never inside a thigh band
    if (p === rig.legL) return "legL";
    if (p === rig.legR) return "legR";
    if (p === rig.hips || p === rig.g) return "hips";
  }
  const m = /^base-(hip|kn)([LR])/.exec(o.name || "");
  return m ? (m[1] === "kn" ? "leg" + m[2] : "hips") : "hips";
}
// every body vertex (arms and head left out) in world space, called with each (and the joint it moves with)
function eachBodyPoint(rig, fn) {
  rig.g.updateMatrixWorld(true);
  const sk = new Set();
  for (const o of bodyMeshes(rig)) {
    if (o.isSkinnedMesh && o.skeleton && !sk.has(o.skeleton)) { sk.add(o.skeleton); o.skeleton.update(); }
    if (!o.isSkinnedMesh && isArmOrHead(rig, o)) continue;
    const G = o.geometry, P = G.attributes.position, idx = G.attributes.skinIndex, wt = G.attributes.skinWeight;
    const morph = G.morphAttributes && G.morphAttributes.position, inf = o.morphTargetInfluences;
    let armBone = null, own = null;
    const own0 = ownerOf(rig, o);
    if (o.isSkinnedMesh) { armBone = o.skeleton.bones.map((b) => isArmOrHead(rig, b)); own = o.skeleton.bones.map((b) => ownerOf(rig, b)); }
    const step = P.count > 24000 ? 2 : 1;
    for (let i = 0; i < P.count; i += step) {
      let ow = own0;
      if (armBone && idx && wt) {   // the vertex's strongest joint
        let bj = 0, bw = -1;
        for (let k = 0; k < 4; k++) { const ww = comp(wt, i, k); if (ww > bw) { bw = ww; bj = comp(idx, i, k); } }
        if (armBone[bj]) continue;
        ow = own[bj];
      }
      if (o.isSkinnedMesh) {
        if (morph && inf) { _v.fromBufferAttribute(P, i); for (let m = 0; m < morph.length; m++) if (inf[m]) { _w.fromBufferAttribute(morph[m], i); if (G.morphTargetsRelative) _v.addScaledVector(_w, inf[m]); else _v.addScaledVector(_w.sub(_v), inf[m]); } }
        skinned(o, i, _v, morph && inf);
      } else _v.fromBufferAttribute(P, i);
      _v.applyMatrix4(o.matrixWorld);
      fn(_v, ow);
    }
  }
}
const _sb = new THREE.Vector3(), _sm = new THREE.Matrix4(), _sv = new THREE.Vector3(), _sp = new THREE.Vector3();
function skinned(o, i, out, keep) {   // three r128 boneTransform, taking an already-morphed position
  const G = o.geometry, sk = o.skeleton, idx = G.attributes.skinIndex, wt = G.attributes.skinWeight;
  if (keep) _sp.copy(out); else _sp.fromBufferAttribute(G.attributes.position, i);
  _sb.copy(_sp).applyMatrix4(o.bindMatrix);
  out.set(0, 0, 0);
  for (let k = 0; k < 4; k++) {
    const ww = comp(wt, i, k);
    if (ww === 0) continue;
    const b = comp(idx, i, k);
    _sm.multiplyMatrices(sk.bones[b].matrixWorld, sk.boneInverses[b]);
    out.addScaledVector(_sv.copy(_sb).applyMatrix4(_sm), ww);
  }
  return out.applyMatrix4(o.bindMatrixInverse);
}
// the measures the holsters and slings are placed by: the body's points round each thigh (in the thigh's space) and
// across the back (in the hips' space), kept so each gun is placed against the body exactly under its own outline
export function measureBody(rig) {
  const inv = { legL: new THREE.Matrix4(), legR: new THREE.Matrix4(), hips: new THREE.Matrix4() };
  rig.g.updateMatrixWorld(true);
  for (const k in inv) inv[k].copy(rig[k].matrixWorld).invert();
  const leg = { legL: [], legR: [] }, ring = { legL: [], legR: [] }, back = [];
  const B = { front: 0, side: 0.1, top: 0.45, ok: false };
  const l = new THREE.Vector3();
  eachBodyPoint(rig, (p, ow) => {
    for (const k of ["legL", "legR"]) {
      l.copy(p).applyMatrix4(inv[k]);
      if (l.y < 0.14 && l.y > -0.46 && Math.abs(l.x) < 0.15) { leg[k].push(l.x, l.y, l.z); if (ow === k) ring[k].push(l.x, l.y, l.z); }
    }
    l.copy(p).applyMatrix4(inv.hips);
    if (l.y < -0.3 || l.y > 0.8 || Math.abs(l.x) > 0.34) return;
    if (l.z < 0.06) { back.push(l.x, l.y, l.z); B.ok = true; }
    if (l.y > 0.2 && l.y < 0.5 && Math.abs(l.x) < 0.14) B.front = Math.max(B.front, l.z);
    if (l.y > 0.05 && l.y < 0.3 && Math.abs(l.z) < 0.08 && Math.abs(l.x) < 0.24) B.side = Math.max(B.side, Math.abs(l.x));
    if (Math.abs(l.x) > 0.08 && Math.abs(l.x) < 0.16 && l.y < 0.75) B.top = Math.max(B.top, l.y);
  });
  if (!B.ok) B.front = 0.12;
  const f32 = (o) => ({ legL: new Float32Array(o.legL), legR: new Float32Array(o.legR) });
  return { leg: f32(leg), ring: f32(ring), back: new Float32Array(back), B };
}
// a thigh's cross-section at height y: the ellipse (centre, radii) that holds every point within 1.5 cm of y
function thighRing(P, y) {
  let x0 = 9, x1 = -9, z0 = 9, z1 = -9, n = 0;
  for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - y) < 0.015) { const x = P[i], z = P[i + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); n++; }
  if (n < 6) return null;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  let rx = Math.max(0.03, (x1 - x0) / 2), rz = Math.max(0.03, (z1 - z0) / 2), k = 1;
  for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - y) < 0.015) k = Math.max(k, Math.hypot((P[i] - cx) / rx, (P[i + 2] - cz) / rz));
  return { cx, cz, rx: rx * k + 0.016, rz: rz * k + 0.016 };   // 1.6 cm slack: the skin slides with the stride (fuller BASE thighs)
}
const RING = [-0.19, -0.31];

// ------------------------------------------------------------------------------------------------ the carry visuals
function slotView(rig, s) {
  const V = rig.carryV || (rig.carryV = { slots: {}, fit: null, key: "", t: 0 });
  if (V.slots[s]) return V.slots[s];
  const g = new THREE.Group();   // origin: the gun's grip
  g.userData.noFit = true;
  const extra = new THREE.Group(); extra.userData.noFit = true;   // holster bands / straps in the joint's space
  // a holster can turn round the thigh (seated or lying down it goes to the top of the leg, not into the seat or ground):
  // pivot at the thigh's middle, inner undoes the pivot's offset so g and extra stay in the leg's space
  let pivot = null, inner = rig[JOINT[s]];
  if (s.startsWith("hol")) {
    pivot = new THREE.Group(); pivot.userData.noFit = true; rig[JOINT[s]].add(pivot);
    inner = new THREE.Group(); inner.userData.noFit = true; pivot.add(inner);
  }
  inner.add(g); inner.add(extra);
  return (V.slots[s] = { g, extra, pivot, inner, turn: 0, id: null, gun: null, sheath: null, key: "" });
}
function clearExtra(S) {
  for (const o of S.extra.children.slice()) { S.extra.remove(o); o.traverse((c) => { if (c.geometry && c.geometry.dispose) c.geometry.dispose(); }); }
  if (S.sheath) { S.g.remove(S.sheath); S.sheath.traverse((c) => { if (c.geometry && c.geometry.dispose) c.geometry.dispose(); }); S.sheath = null; }
}
function place(rig, s, S, id, F) {
  const M = mats(), B = gunBox(id);
  clearExtra(S);
  const mesh = (geo, mat, parent) => { const o = new THREE.Mesh(geo, mat); o.castShadow = true; o.userData.noFit = true; parent.add(o); return o; };
  if (s === "holR" || s === "holL") {
    const leg = JOINT[s], side = s === "holR" ? -1 : 1, P = F.leg[leg];
    // the gun lies along the outside of the thigh, top forward, grip back, tilted to follow the thigh's taper, and
    // pushed out until every body point under its outline is inside it by the leather and a few millimetres
    const yGrip = 0.045, zG = 0.02, clear = 0.012;   // the grip at the hand's height with the arm hanging
    const inner = side < 0 ? B.box.max.x : -B.box.min.x;
    const outAt = (y) => { let m = 0.05; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1] - y) < 0.03) m = Math.max(m, side * P[i]); return m; };
    const yTop = yGrip + 0.02, yBot = yGrip + B.box.min.y;
    const slope = Math.max(-0.25, Math.min(0.25, (outAt(yTop) - outAt(yBot)) / Math.max(0.05, yTop - yBot)));   // outward per metre up
    const th = -side * Math.atan(slope), c = Math.cos(th), sn = Math.sin(th);
    let x0 = 0;
    for (let i = 0; i < P.length; i += 3) {
      const dx0 = P[i], dy = P[i + 1] - yGrip, dz = P[i + 2] - zG;
      // the point in gun space (gun x along the thigh's side): only points under the gun's outline count
      const gy = -sn * dx0 + c * dy;
      if (gy < B.box.min.y - 0.006 || gy > B.box.max.y + 0.006 || dz < B.box.min.z - 0.006 || dz > B.box.max.z + 0.006) continue;
      // side*gx <= -(inner + clear), gx = c*(x - side*x0) + sn*dy  =>  x0 >= (side*c*x + side*sn*dy + inner + clear) / c
      x0 = Math.max(x0, (side * c * dx0 + side * sn * dy + inner + clear) / c);
    }
    { const R0 = thighRing(F.ring[leg], RING[0]); const cx = R0 ? R0.cx : 0, cz = R0 ? R0.cz : 0; S.pivot.position.set(cx, 0, cz); S.inner.position.set(-cx, 0, -cz); }
    S.g.position.set(side * x0, yGrip, zG);
    S.g.rotation.set(0, 0, th);   // the lower end comes in with the thigh
    S.sheath = new THREE.Group(); S.sheath.userData.noFit = true;
    const [sh, cap, D] = sheathGeo(id);
    mesh(sh, M.leather, S.sheath).material.side = THREE.DoubleSide;
    mesh(cap, M.leather, S.sheath);
    sheathDetail(D, M, S.sheath);
    S.g.add(S.sheath);
    // drop strap from under the belt to the holster's mouth, and two bands round the thigh
    S.g.updateWorldMatrix(true, true);   // through the pivot and its inner group (new ones have stale matrices)
    const top = rig[leg].worldToLocal(S.g.localToWorld(new THREE.Vector3(0, -0.02, (B.low.min.z + B.low.max.z) / 2)));
    const dropLen = 0.02 - top.y;
    // (R15.8: a thin drop strap, stitched down both edges, a brass rivet at each end; each detail a child of the
    // piece it is on, so the pieces stay one mesh each)
    const DW = 0.02, dropGeo = new THREE.BoxGeometry(0.004, dropLen, DW), duv = dropGeo.attributes.uv;
    for (let i = 0; i < duv.count; i++) duv.setXY(i, duv.getX(i) * DW / TILE, duv.getY(i) * dropLen / TILE);
    const d = mesh(dropGeo, M.dark, S.extra);
    d.position.set(top.x + side * (B.half + 0.01), top.y + dropLen / 2, top.z);
    {
      const path = [];
      for (let i = 0; i <= 4; i++) { const y = dropLen / 2 - 0.006 - (dropLen - 0.012) * (i / 4); path.push([new THREE.Vector3(side * 0.002, y, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), (dropLen - 0.012) * (i / 4)]); }
      for (const l of [-1, 1]) { const st = new THREE.Mesh(stitches(path, l * (DW / 2 - 0.0028), 0.0004, (q, o) => o.set(side, 0, 0)), M.stitch); st.userData.noFit = true; d.add(st); }
      for (const y of [dropLen / 2 - 0.007, -dropLen / 2 + 0.007]) {
        const rv = rivet(M); rv.position.set(side * 0.002, y, 0); rv.rotation.z = -side * Math.PI / 2; rv.userData.noFit = true; d.add(rv);
      }
    }
    for (const h of RING) {
      const R = thighRing(F.ring[leg], h);
      if (!R) continue;
      const BW = 0.02;   // a thin band (was 2.6 cm)
      const b = mesh(band(R.cx, R.cz, R.rx, R.rz, h, BW), M.strap, S.extra);
      // stitched along both edges, 2.5 mm in
      const ring = ringPath(R.cx, R.cz, R.rx + 0.0008, R.rz + 0.0008, h);
      for (const l of [-1, 1]) { const st = new THREE.Mesh(stitches(ring, l * (BW / 2 - 0.0025), 0, (q, o) => o.set(q.x - R.cx, 0, q.z - R.cz).normalize()), M.stitch); st.userData.noFit = true; b.add(st); }
      // the buckle on the outside front of the thigh, flat on the band
      const a = Math.atan2(0.45, side * 0.9), bp = new THREE.Vector3(R.cx + Math.cos(a) * R.rx, h, R.cz + Math.sin(a) * R.rz);
      const nrm = new THREE.Vector3(Math.cos(a) / R.rx, 0, Math.sin(a) / R.rz).normalize(), tan = new THREE.Vector3(-Math.sin(a) * R.rx, 0, Math.cos(a) * R.rz).normalize();
      const bk = buckleGroup(BW, M);
      bk.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(nrm, new THREE.Vector3().crossVectors(tan, nrm).normalize(), tan));
      bk.position.copy(bp);
      bk.traverse((o) => { o.userData.noFit = true; });
      b.add(bk);
    }
    return;
  }
  // long guns on the back: the gun's side flat on the back, top toward the spine, muzzle up. Pushed back until every
  // body point under its outline (and, for the shoulder gun, every point of the gun across the back) clears it
  const tilt = s === "sling" ? 0.08 : -0.62;   // + leans the muzzle to the right (-x)
  const grip = s === "sling" ? [-0.075, 0.17] : [-0.03, 0.2];
  // basis: gun -y up, gun +z toward +x (the spine side for the right-shoulder gun), gun +x into the back (+z)
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0), new THREE.Vector3(1, 0, 0));
  S.g.quaternion.setFromRotationMatrix(m).premultiply(_q.setFromAxisAngle(_w.set(0, 0, 1), tilt));
  const ca = Math.cos(tilt), sa = Math.sin(tilt);
  const zFor = (x, y, z, pad) => {   // gun-space (y, z) of a point from its hips (x, y): only the in-plane turn matters
    const dx = x - grip[0], dy = y - grip[1];
    const ux = ca * dx + sa * dy, uy = -sa * dx + ca * dy;   // un-tilted
    const gy = -uy, gz = ux;
    if (gy < B.box.min.y - pad || gy > B.box.max.y + pad || gz < B.box.min.z - pad || gz > B.box.max.z + pad) return 9;
    return z - B.box.max.x - 0.008;   // 8 mm off the cloth
  };
  let z = -0.1;
  const BP = F.back;
  for (let i = 0; i < BP.length; i += 3) z = Math.min(z, zFor(BP[i], BP[i + 1], BP[i + 2], 0.008));
  const Bo = s === "sling" && rig.carryV.slots.back;
  if (Bo && Bo.id && Bo.gun) {   // over the gun across the back where they cross
    Bo.g.updateMatrix();
    Bo.gun.traverse((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 2) { _v.fromBufferAttribute(p, i).applyMatrix4(o.matrix).applyMatrix4(Bo.g.matrix); z = Math.min(z, zFor(_v.x, _v.y, _v.z, 0.004)); }
    });
  }
  S.g.position.set(grip[0], grip[1], z);
  S.g.updateMatrix();
  const BK = F.B, zIn = z + B.box.max.x;
  // the strap: from the swivel near the muzzle over the shoulder on the muzzle's side, across the chest to the other
  // hip, round the side and back to the swivel at the stock
  const gp = (x, y, zz) => new THREE.Vector3(x, y, zz).applyMatrix4(S.g.matrix);
  const fr = gp(0, B.box.min.y * 0.72, B.box.min.z + 0.01), rr = gp(0, B.box.max.y - 0.03, B.box.min.z + 0.015);
  const sx = s === "sling" ? -1 : 1, top = BK.top + 0.014, front = BK.front + 0.014, side = BK.side + 0.012;
  const pts = [fr,
    new THREE.Vector3(sx * 0.12, top - 0.02, zIn * 0.55),
    new THREE.Vector3(sx * 0.12, top, 0),
    new THREE.Vector3(sx * 0.1, top - 0.08, front * 0.8),
    new THREE.Vector3(0, 0.3, front + 0.004),
    new THREE.Vector3(-sx * 0.12, 0.15, front * 0.9),
    new THREE.Vector3(-sx * side, 0.1, 0),
    new THREE.Vector3(-sx * 0.13, 0.09, zIn * 0.9),
    rr];
  const outward = (p, o) => o.set(p.x * 0.5, Math.max(0, p.y - 0.45) * 2, p.z).normalize();
  // R15.8: a slim sling (3 cm, was 3.6), stitched down both edges, a brass buckle on the chest piece and brass rings
  // where it meets the gun's swivels
  const SW = s === "sling" ? 0.03 : 0.027;
  const rb = mesh(ribbon(pts, SW, outward), M.strap, S.extra), path = rb.geometry.userData.path;
  const kids = [];
  for (const l of [-1, 1]) kids.push(new THREE.Mesh(stitches(path, l * (SW / 2 - 0.003), 0.0008, outward), M.stitch));
  {
    const L = path[path.length - 1][3], d = L * 0.52;
    let i = 1; while (i < path.length - 1 && path[i][3] < d) i++;
    const [p, t, a] = path[i], o = new THREE.Vector3();
    outward(p, o);
    const bk = buckleGroup(SW, M);
    bk.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(o, a, new THREE.Vector3().crossVectors(o, a).normalize()));
    bk.position.copy(p).addScaledVector(o, 0.001);
    kids.push(bk);
    void t;
  }
  for (const e of [path[0], path[path.length - 1]]) {
    const ringM = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0016, 6, 14), M.buckle);
    ringM.position.copy(e[0]); ringM.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), e[2]);
    kids.push(ringM);
  }
  for (const k of kids) { k.traverse((o) => { o.userData.noFit = true; if (o.isMesh) o.castShadow = true; }); rb.add(k); }
}
// update the carried guns on a rig. C: the loadout ({holR, holL, sling, back}); hand: the gun id shown in the hand
// (not in its place); hideBack: the long guns stay off the body (seated in a car, a parachute pack on)
// opts.seated: in a vehicle (nothing carried shows: long guns come off the back, holsters would be in the door);
// opts.level: 0..1, lying prone (the holsters turn to the top of the thigh)
// building the carry meshes draws random numbers (three.js gives every new geometry, material and mesh a random
// uuid; a holster refit is ~1,000 of them): give that work its own stream, so the game's shared Math.random (seeded in
// checks) runs the same however often the holsters are rebuilt (as npc-crowd.js does for the crowd's bodies)
let _hs = 0x5eed40 >>> 0;
function carryRand() { _hs = (_hs + 0x6d2b79f5) >>> 0; let t = _hs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const SHARED = Math.random;   // the game's own generator (a body that already runs on its own stream, the crowd's, keeps it)
function ownDice(fn) { const R = Math.random; if (R !== SHARED) return fn(); Math.random = carryRand; try { return fn(); } finally { Math.random = R; } }
export function updateCarry(rig, C, hand, hideBack, dt, opts = {}) {
  const V = rig.carryV || (rig.carryV = { slots: {}, fit: null, key: "", t: 0 });
  V.t -= dt;
  if (V.t <= 0 || !V.fit) {
    V.t = 0.5;
    const k = fitKey(rig);
    if (k !== V.key) { V.key = k; V.fit = measureBody(rig); V.gen = (V.gen || 0) + 1; }
  }
  for (const s of ORDER) {
    const id = C ? C[s] : null;
    if (!id && !V.slots[s]) continue;
    const S = slotView(rig, s);
    if (S.id !== id) {
      if (S.gun) { S.g.remove(S.gun); S.gun.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); S.gun = null; }
      S.id = id; S.key = "";
      if (id) { S.gun = ownDice(() => buildWeapon(WEAPONS[WI[id]], gunMat, woodMat)); S.gun.traverse((o) => { if (o.isMesh) o.castShadow = true; o.userData.noFit = true; }); S.g.add(S.gun); }
    }
    const want = id ? V.gen + ":" + id + ":" + (s === "sling" && V.slots.back ? V.slots.back.key : "") : "";
    if (S.key !== want) { S.key = want; if (id) ownDice(() => place(rig, s, S, id, V.fit)); else clearExtra(S); }
    const back = s === "sling" || s === "back";
    const on = !!id && !(back && hideBack) && !opts.seated;
    const inPlace = on && hand !== id;
    S.g.visible = on;
    if (S.gun) S.gun.visible = inPlace;
    if (S.sheath) S.sheath.visible = on;   // an empty holster stays on the leg
    S.extra.visible = back ? inPlace : on;   // a sling goes with its gun
    if (S.pivot) turnHolster(rig, s, S, dt, opts.level || 0);
  }
}
// lying prone the holster turns round the thigh toward its top side, so it never goes into the ground
const _lq = new THREE.Quaternion(), _ax = new THREE.Vector3();
function turnHolster(rig, s, S, dt, k) {
  const leg = rig[JOINT[s]], side = s === "holR" ? -1 : 1;
  leg.getWorldQuaternion(_lq);
  let target = 0;
  if (k > 0) {   // the turn (about the thigh) that points the holster's outer side most upward
    const a = _ax.set(1, 0, 0).applyQuaternion(_lq).y, c = _ax.set(0, 0, 1).applyQuaternion(_lq).y;
    let best = -9;
    for (let i = 0; i <= 12; i++) { const th = -Math.PI / 2 + (i * Math.PI) / 12, u = side * (a * Math.cos(th) - c * Math.sin(th)); if (u > best) { best = u; target = th; } }
    target *= k;
  }
  S.turn += (target - S.turn) * Math.min(1, dt * 8);
  if (!Number.isFinite(S.turn)) S.turn = 0;
  S.pivot.rotation.set(0, S.turn, 0);
}
// where a place's gun is (grip point, world) and how it's turned
export function slotWorld(rig, s, pos, quat) {
  const S = rig.carryV && rig.carryV.slots[s];
  if (!S) return false;
  S.g.updateWorldMatrix(true, false);
  S.g.getWorldPosition(pos); if (quat) S.g.getWorldQuaternion(quat);
  return true;
}

// ------------------------------------------------------------------------------------------------ the swap motion
// steps: each moves one or both hands to a target over a time; an event fires at its end
const SW = { on: false, steps: [], k: 0, t: 0, hand: null, tmp: null, from: null, to: null,
  G: { w: 0, w0: 0, a: null, b: null }, S: { w: 0, w0: 0, a: null, b: null }, ret: 0, done: null };
const DUR = { hol: 0.14, long: 0.21, H: 0.13, back: 0.17 };   // taking a gun out (a long gun comes round slower)
const PUT = { hol: 0.12, long: 0.16 };   // putting one away is quicker
const putT = (s) => PUT[s.startsWith("hol") ? "hol" : "long"], takeT = (s) => DUR[s.startsWith("hol") ? "hol" : "long"];
export const swapState = SW;
export function swapping() { return SW.on; }
export function handShows(fallback) { return SW.on ? SW.hand : fallback; }
// time until the new gun is in the hand (the game holds fire until then); the hands then ease back into the pose
export function swapTime(fromSlot, toSlot) {
  let t = 0;
  if (fromSlot) t += fromSlot === "holL" ? DUR.H + PUT.hol : putT(fromSlot);
  if (toSlot) t += toSlot === "holL" ? DUR.hol + DUR.H : takeT(toSlot);
  return t;
}
export function finishSwap() {
  if (!SW.on) return;
  for (let k = SW.k; k < SW.steps.length; k++) if (SW.steps[k].end) SW.steps[k].end();
  SW.on = false; SW.tmp = null; SW.G.w = SW.S.w = 0;
}
// fromId / toId: weapon ids (null or a melee / fists: nothing to put away / take out). Returns the swap's length (s)
export function startSwap(C, fromId, toId) {
  finishSwap();
  const fs = fromId && slotOf(C, fromId), ts = toId && slotOf(C, toId);
  if (!fs && !ts) return 0;
  const st = [];
  SW.hand = fromId && fs ? fromId : null; SW.tmp = null; SW.from = fromId; SW.to = toId;
  const mv = (hand, target, d, end) => st.push({ hand, target, d, end });
  if (fs === "holL") {   // both hands meet in front, the left hand takes it and puts it in the left holster
    mv("SG", "H", DUR.H, () => { SW.tmp = SW.hand; SW.hand = null; });
    mv("S", "holL", PUT.hol, () => { SW.tmp = null; });
  } else if (fs) mv("G", fs, putT(fs), () => { SW.hand = null; });
  if (ts === "holL") {
    mv("S", "holL", DUR.hol, () => { SW.tmp = toId; });
    mv("SG", "H", DUR.H, () => { SW.hand = toId; SW.tmp = null; });
  } else if (ts) mv("G", ts, takeT(ts), () => { SW.hand = toId; });
  SW.steps = st; SW.k = 0; SW.t = 0; SW.on = true; SW.ret = 0;
  SW.G.w = SW.G.w0 = 0; SW.S.w = SW.S.w0 = 0; SW.G.a = SW.G.b = SW.S.a = SW.S.b = null;
  SW.done = toId;
  return swapTime(fs, ts);
}
const easeIO = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _hq = new THREE.Quaternion();
const _pole = new THREE.Vector3(), _fq = new THREE.Quaternion(), _hp = new THREE.Vector3();
const _pt = new THREE.Vector3(), _gw = new THREE.Vector3();
const _QH = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -1.25);   // the gun held across the chest
function resolve(rig, target, pos, quat) {
  if (target === "H") {
    rig.hips.updateWorldMatrix(true, false);
    pos.set(-0.03, 0.27, 0.32).applyMatrix4(rig.hips.matrixWorld);
    rig.hips.getWorldQuaternion(quat).multiply(_QH);
    return true;
  }
  return slotWorld(rig, target, pos, quat);
}
function poleFor(rig, arm, target, out) {
  const sx = arm === "G" ? -1 : 1;
  if (target === "H") out.set(sx, -0.8, -0.2); else if (target === "sling" || target === "back") out.set(sx, 0.5, 0.25); else out.set(sx, -0.1, -0.7);
  return out.applyQuaternion(rig.hips.getWorldQuaternion(_hq)).normalize();
}
// called after the arms are posed for the frame (35b blendPose): moves the hands through the swap and turns the gun
// in the hand (gunGroup) to meet its place. tmpModel: an object for the gun in the left hand (any group; shown here)
export function swapPose(rig, dt, gunGroup, tmpView) {
  if (!SW.on) { if (tmpView) tmpView.visible = false; return; }
  const H = { G: SW.G, S: SW.S };
  SW.err = 0;
  let p = 1, step = SW.steps[SW.k];
  if (step) {
    SW.t += dt;
    p = Math.min(1, SW.t / step.d);
    for (const h of step.hand) { const s = H[h]; if (s.b !== step.target) { s.a = s.b || step.target; s.b = step.target; s.w0 = s.w; } }
    const e = easeIO(p);
    for (const h of step.hand) H[h].w = H[h].w0 + (1 - H[h].w0) * e;
  } else {   // all done: both hands go back into the pose
    if (SW.ret === 0) { SW.G.wr = SW.G.w; SW.S.wr = SW.S.w; }
    SW.ret += dt / DUR.back;
    const e = easeIO(Math.min(1, SW.ret));
    SW.G.w = (1 - e) * SW.G.wr; SW.S.w = (1 - e) * SW.S.wr;
    if (SW.ret >= 1) { SW.on = false; SW.G.w = SW.S.w = 0; }
  }
  const pk = step ? easeIO(p) : 1;
  for (const h of ["G", "S"]) {
    const s = H[h];
    if (!s.b || s.w <= 0.001) continue;
    if (!resolve(rig, s.a, _pa, _qa) || !resolve(rig, s.b, _pb, _qb)) continue;
    const moving = step && step.hand.includes(h);
    if (moving) { _pa.lerp(_pb, pk); _qa.slerp(_qb, pk); } else { _pa.copy(_pb); _qa.copy(_qb); }
    const arm = h === "G" ? rig.armL : rig.armR, fore = h === "G" ? rig.foreL : rig.foreR;
    const held = h === "G" && gunGroup && (SW.hand || SW.to);   // the gun it holds, or is about to take
    _pt.copy(_pa);
    for (let it = 0; it < (held ? 3 : 1); it++) {
      reachArm(arm, fore, _pt, poleFor(rig, h, s.b, _pole), s.w);
      fore.updateWorldMatrix(true, false);
      if (h === "G" && gunGroup) {   // the gun in the hand turns to meet its place (also the frame it comes out)
        fore.getWorldQuaternion(_fq).invert();
        _qb.copy(_fq).multiply(_qa);
        gunGroup.quaternion.slerp(_qb, Math.min(1, s.w));
      }
      if (!held) break;
      // R15.6: the gun sits in the fist (grip-hands placeGun), not on the palm point, so the hand goes where the
      // gun's grip then lands on its place
      placeGun(gunGroup, held);
      gunGroup.updateWorldMatrix(false, false);
      _gw.setFromMatrixPosition(gunGroup.matrixWorld);
      _pt.addScaledVector(_gw.sub(_pa), -1);
    }
    if (held) { gunGroup.updateWorldMatrix(false, false); SW.err = _gw.setFromMatrixPosition(gunGroup.matrixWorld).distanceTo(_pa); }
    if (h === "S" && tmpView) {
      fore.localToWorld(_hp.set(0, -HAND, 0));
      tmpView.position.copy(_hp); tmpView.quaternion.copy(_qa);
    }
  }
  if (tmpView) tmpView.visible = !!SW.tmp;
  // a step's end (a gun into its place, out of it, or across to the other hand) comes once the hands are there
  // (running, the thigh swings away: the hand catches up first, for a moment at most, so the gun never jumps)
  const late = step ? SW.t - step.d : 0;   // only while the gap closes (a gap that stays, as in first person, doesn't hold it up)
  const wait = step && p >= 1 && step.hand.includes("G") && SW.err > 0.01 && late < 0.35 && (late < 0.05 || SW.err < SW.errWas - 0.0005);
  SW.errWas = SW.err;
  if (wait) return;
  if (step && p >= 1) { if (step.end) step.end(); SW.k++; SW.t = 0; for (const h of step.hand) H[h].a = H[h].b; }
}
// for scripts/check-holsters.mjs: the body points the fit is measured from
export function eachBodyPointForCheck(rig, fn) { eachBodyPoint(rig, fn); }
export { ownerOf };
