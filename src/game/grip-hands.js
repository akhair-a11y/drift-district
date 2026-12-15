// R15.6 hands that grip the gun: while a gun is in the hand, the gun hand closes into a fist round the grip
// (palm on the outside of the grip, three fingers wrapped round the front, the index finger curled onto the
// trigger, the thumb over the top on the far side), and the other hand, when it is on the gun, cups the
// foregrip from below (fingers up the far side, thumb along the near side) or, on a pistol, wraps over the gun
// hand's fingers.
// The hands are a real rigged hand model (WebXR Input Profiles "generic hand", MIT, assets/models/hands/), posed
// onto each gun by tools/hands/pose-hands.mjs (fingers curled joint by joint until they meet the grip, the index on
// the trigger, the thumb round the far side) and baked into src/game/models/hands.js. They ride on the gun
// itself, so they always sit on it: in first and
// third person, aiming, walking, shooting and swapping. The body's own hand hides meanwhile (NEW and classic: the
// hand piece; BASE: its hand bone shrinks to the wrist), and comes back the moment the gun is put away or the
// other hand leaves the gun (reloads, pumps, bolts, one-handed holds).
// placeGun() puts the gun in the hand so the fist's wrist meets the end of the forearm (fp-aim.js calls it).
import * as THREE from "three";
import { HANDS } from "./models/hands.js";

// each gun's grip, in gun space (barrel -y, top +z, origin at the top of the grip): centre of the grip's top
// (y, z), half depth (front to back), half width, slant back from upright (rad), and where the other hand
// goes (gun y; "pistol" = over the gun hand)
const GRIPS = {
  pistol:   { y: 0.022, z: -0.004, d: 0.026, w: 0.018, tilt: 0.22, sup: "pistol" },
  revolver: { y: -0.004, z: -0.012, d: 0.022, w: 0.015, tilt: 0.42, sup: "pistol" },
  smg:      { y: 0.022, z: -0.016, d: 0.026, w: 0.017, tilt: 0.12, sup: "pistol" },
  rifle:    { y: 0.026, z: -0.006, d: 0.023, w: 0.013, tilt: 0.38 },
  sniper:   { y: 0.034, z: -0.008, d: 0.027, w: 0.018, tilt: 0.34 },
  shotgun:  { y: 0.034, z: 0.006, d: 0.028, w: 0.018, tilt: 0.9 },
  rpg:      { y: 0.02, z: -0.03, d: 0.024, w: 0.016, tilt: 0.15 },
  bat:      { y: 0, z: 0, d: 0.0165, w: 0.0165, tilt: 0, sup: "pistol" },   // R15.7 both hands round the handle
};
export const gripSpec = (id) => GRIPS[id] || null;

// ---------------------------------------------------------------- the baked hands
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function shade(g, tone) {   // a flat skin tone for vertex-coloured skin materials
  const n = g.attributes.position.count, c = new Float32Array(n * 3).fill(tone);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}
function handGeo(H) {   // int16 positions (0.1 mm) and uint16 indices, base64
  const raw = typeof atob === "function" ? Uint8Array.from(atob(H.b64), (c) => c.charCodeAt(0)) : new Uint8Array(Buffer.from(H.b64, "base64"));
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), pos = new Float32Array(H.nv * 3), idx = new Uint16Array(H.ni);
  let o = 0;
  for (let i = 0; i < H.nv * 3; i++) { pos[i] = dv.getInt16(o, true) / 10000; o += 2; }
  for (let i = 0; i < H.ni; i++) { idx[i] = dv.getUint16(o, true); o += 2; }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  return { geo: g, wrist: V(...H.wrist) };
}

// grip space → gun space
function gripMatrix(G) {
  return new THREE.Matrix4().compose(V(0, G.y, G.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-G.tilt, 0, 0)), V(1, 1, 1));
}
const BUILT = {};
function built(id) {
  if (BUILT[id]) return BUILT[id];
  const G = GRIPS[id];
  if (!G) return null;
  const M = gripMatrix(G);
  const f = handGeo(HANDS.fist[id]);
  f.geo.applyMatrix4(M); f.wrist.applyMatrix4(M);
  let sup = null;
  if (G.sup === "pistol") { sup = handGeo(HANDS.sup[id]); sup.geo.applyMatrix4(M); sup.wrist.applyMatrix4(M); sup.fixed = true; }
  else { sup = handGeo(HANDS.cup); sup.fixed = false; }
  return (BUILT[id] = { fist: f, sup });
}
export const fistWrist = (id) => { const b = built(id); return b ? b.fist.wrist : null; };
export const gripSupWrist = (id) => { const b = built(id); return b && b.sup.fixed ? b.sup.wrist : null; };   // the other hand's wrist, gun space

// ---------------------------------------------------------------- per rig
// the gun group's place in the forearm so the fist's wrist meets the end of the forearm (forearm space wrist
// at y -0.2; the old palm point was y -0.25): turning the gun bends it at the wrist
const _w = new THREE.Vector3();
export function gunOffset(id, out) {   // gun origin from the palm point (0,-0.25,0), in gun space
  const wr = fistWrist(id);
  if (!wr) return out.set(0, 0, 0);
  return out.set(0, 0.05, 0).sub(wr);
}
export function placeGun(gunGroup, id) {   // third person: pivot at the wrist
  const wr = fistWrist(id);
  if (!wr) { gunGroup.position.set(0, -0.25, 0); return; }
  _w.copy(wr).applyQuaternion(gunGroup.quaternion);
  gunGroup.position.set(0, -0.2, 0).sub(_w);
}

const ST = new WeakMap();
function stateOf(rig, gunGroup) {
  let s = ST.get(rig);
  if (s) return s;
  const mat = new THREE.MeshStandardMaterial({ color: 0xd9a878, roughness: 0.7 });
  const fist = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  fist.name = "grip-fist"; fist.castShadow = true; fist.visible = false;
  const sup = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  sup.name = "grip-support"; sup.castShadow = true; sup.visible = false;
  gunGroup.add(fist); gunGroup.add(sup);
  // the wrist between the support cup and the forearm (it follows the forearm each frame)
  const link = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 1, 12, 1, true).translate(0, 0.5, 0), mat);
  link.name = "grip-link"; link.visible = false;
  gunGroup.add(link);
  s = { fist, sup, link, mat, id: null, geos: {}, on: false, supOn: false, base: null };
  ST.set(rig, s);
  return s;
}
function skinOf(rig) {   // the material the body's hands wear now (BASE: its skin), for colour and vertex tone
  if (rig.base && rig.base.mesh && rig.base.mesh.visible) {
    const m = rig.base.skinMat || (Array.isArray(rig.base.mats) ? rig.base.mats[0] : null);
    if (m) return { mat: m, tone: 0.92 };
  }
  const h = rig.partsL && rig.partsL.hand;
  if (!h) return null;
  let tone = 1;
  const c = h.geometry.attributes.color;
  if (c && h.material.vertexColors) {   // match the baked shading's average
    let sum = 0; for (let i = 0; i < c.count; i += 7) sum += c.getX(i) + c.getY(i) + c.getZ(i);
    tone = sum / (Math.ceil(c.count / 7) * 3);
  }
  return { mat: h.material, tone };
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
const _mi = new THREE.Matrix4();
/**
 * Each frame, after the arms and the gun are posed. rig: the person's rig; gunGroup: the group in its gun hand;
 * model: the gun model in the hand (visible) or null; id: the gun's id; support: is the other hand meant to be
 * on the gun now (not reloading, not one-handed); under(y): the gun's underside height at gun y.
 */
export function stepGripHands(rig, gunGroup, model, id, support, under) {
  const s = stateOf(rig, gunGroup);
  const B = built(id);
  const on = !!(model && B && model.visible && model.parent === gunGroup && gunGroup.visible);
  const sk = on ? skinOf(rig) : null;
  if (on && sk) {
    if (s.id !== id || s.tone !== sk.tone) {
      s.id = id; s.tone = sk.tone;
      s.fist.geometry = shade(B.fist.geo.clone(), sk.tone);
      s.sup.geometry = shade(B.sup.geo.clone(), sk.tone);
    }
    s.mat.color.copy(sk.mat.color);
    if (sk.mat.vertexColors !== s.mat.vertexColors) { s.mat.vertexColors = !!sk.mat.vertexColors; s.mat.needsUpdate = true; }
    s.mat.roughness = sk.mat.roughness ?? 0.7;
  }
  const fistOn = on && !!sk;
  s.fist.visible = fistOn;
  setHand(rig, "L", !fistOn);

  // the other hand: on the gun when it's meant to be and its palm is close to the gun
  let supOn = false;
  if (fistOn && support) {
    rig.foreR.updateWorldMatrix(true, false);
    gunGroup.updateWorldMatrix(true, false);
    _mi.copy(gunGroup.matrixWorld).invert();
    rig.foreR.localToWorld(_a.set(0, -0.25, 0)).applyMatrix4(_mi);   // the palm, in gun space
    rig.foreR.localToWorld(_b.set(0, -0.2, 0)).applyMatrix4(_mi);    // the wrist, in gun space
    if (B.sup.fixed) {
      s.sup.position.set(0, 0, 0); s.sup.quaternion.identity();
      s.supD = _b.distanceTo(B.sup.wrist); supOn = s.supD < 0.09;
      _c.copy(B.sup.wrist);
    } else {
      // under the gun at the palm's place along it
      // (only under a foregrip or barrel: a hand under a magazine or a stock keeps its own open shape)
      const y = Math.min(-0.02, _a.y), z = under(y);
      s.sup.position.set(0, y, z); s.sup.quaternion.identity();
      _c.copy(B.sup.wrist).add(s.sup.position);
      s.supD = _a.distanceTo(s.sup.position);
      s.supOnGuard = z > -0.065;
      supOn = s.supOnGuard && s.supD < (id === "rpg" ? 0.16 : 0.1);
    }
    if (supOn) {   // the wrist from the cup to the end of the forearm
      _b.sub(_c);
      const len = _b.length();
      if (len > 0.004) {
        s.link.visible = true;
        s.link.position.copy(_c);
        s.link.quaternion.setFromUnitVectors(_up, _b.multiplyScalar(1 / len));
        s.link.scale.set(1, len + 0.01, 1);
      } else s.link.visible = false;
    }
  }
  s.sup.visible = supOn;
  if (!supOn) s.link.visible = false;
  setHand(rig, "R", !supOn);
  s.on = fistOn; s.supOn = supOn;
  return s;
}
// show or hide the body's own hand (BASE: shrink the hand bone to the wrist)
function setHand(rig, side, show) {
  const h = rig["parts" + side] && rig["parts" + side].hand;
  if (h && !show) { h.visible = false; h.userData.gripHidden = true; }
  else if (h && h.userData.gripHidden) { h.visible = true; h.userData.gripHidden = false; }
  const bone = rig.base && rig.base.B && rig.base.B["hand" + side];
  if (bone) { const k = show ? 1 : 0.001; if (bone.scale.x !== k) bone.scale.setScalar(k); }
}
export function gripState(rig) { return ST.get(rig) || null; }
