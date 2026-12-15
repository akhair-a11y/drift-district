// Stage 14.3: how a gun sits in the hands.
//  - wrist aim: the gun hand's wrist turns the barrel onto the aim point (the arm pose gets it close, the wrist does the rest)
//  - support hand: a two-bone reach (shoulder → elbow → hand) puts the other hand on the grip (pistols) or the
//    foregrip (long guns), so recoil and walking sway move both hands with the gun
// Works on any rig built by 05-player.js (arms hang from the hips; forearm 0.27 below the shoulder; hand 0.25 below the elbow).
import * as THREE from "three";
import { GUN_INFO } from "./gun-models.js";
import { placeGun } from "./grip-hands.js";
import { handShows } from "./holsters.js";

const UPPER = 0.27, FORE = 0.25;
// where the support hand holds each gun, in the gun's own space (barrel toward -y, top toward +z)
export const GRIP = {
  pistol: [0.0, 0.03, -0.07], revolver: [0.0, 0.03, -0.07], smg: [0.0, 0.03, -0.07],   // the compact SMG: held two-handed on the grip
  rifle: [0.0, -0.15, 0.0], shotgun: [0.0, -0.15, 0.0], sniper: [0.0, -0.17, 0.0], rpg: [0.0, -0.26, 0.03],
};
// R15: the CC0 gun models say where their foregrip is. The other hand goes as far toward it as the arm
// reaches in the aim pose (the old grip points), so it never floats off the gun
const REACH = { rifle: -0.15, shotgun: -0.15, sniper: -0.17, rpg: -0.26 };
for (const id of Object.keys(GUN_INFO)) {
  if (!(id in REACH)) continue;
  const s = GUN_INFO[id].sup;
  GRIP[id] = [0, Math.max(s[1], REACH[id]), Math.min(Math.max(s[2], -0.02), 0.03)];
}
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const _v = new THREE.Vector3(), _t = new THREE.Vector3(), _s = new THREE.Vector3(), _h = new THREE.Vector3(), _e = new THREE.Vector3();
const _a = new THREE.Vector3(), _p = new THREE.Vector3(), _m = new THREE.Matrix4(), _eul = new THREE.Euler();
const DOWN = new THREE.Vector3(0, -1, 0), _ep = new THREE.Vector3(), _hn = new THREE.Vector3();

// turn `gun` (a child of the gun hand's forearm) so its barrel points at world point `at`; w = 0..1 how much
export function wristAim(gun, at, w, maxAng = 0.7) {
  const fore = gun.parent;
  fore.updateWorldMatrix(true, false);
  _v.copy(at); fore.worldToLocal(_v).sub(gun.position);
  if (_v.lengthSq() < 0.04) return;
  _q.setFromUnitVectors(DOWN, _v.normalize());
  const ang = 2 * Math.acos(Math.min(1, Math.abs(_q.w)));
  if (ang > maxAng) _q.slerp(_qi.identity(), 1 - maxAng / ang);   // a wrist only bends so far
  gun.quaternion.slerp(_q, w);
}

// put the hand of `arm` (its forearm `fore`) on world point `target`; pole = world direction the elbow should point
// toward (down and out). w = 0..1 blends from the arm's current pose.
export function reachArm(arm, fore, target, pole, w) {
  if (w <= 0.001) return;
  const par = arm.parent;
  par.updateWorldMatrix(true, false);
  // everything in the parent's (hips') space
  _t.copy(target); par.worldToLocal(_t);
  _s.copy(arm.position);
  _a.subVectors(_t, _s);
  let d = _a.length();
  const dMax = UPPER + FORE - 0.002, dMin = 0.12;
  d = Math.min(dMax, Math.max(dMin, d));
  _a.normalize();
  // elbow bend from the law of cosines; forearm.rotation.x is negative when bent (the hand comes forward)
  const cosE = (UPPER * UPPER + FORE * FORE - d * d) / (2 * UPPER * FORE);
  const bend = -(Math.PI - Math.acos(Math.max(-1, Math.min(1, cosE))));
  // where the hand ends up in the arm's own space with that bend
  _h.set(0, -UPPER, 0).add(_e.set(0, -FORE, 0).applyAxisAngle(_v.set(1, 0, 0), bend));
  _q.setFromUnitVectors(_hn.copy(_h).normalize(), _a);
  // swing the elbow round the shoulder→hand line so it points toward the pole
  _e.set(0, -UPPER, 0).applyQuaternion(_q);
  _p.copy(pole); _m.extractRotation(par.matrixWorld).invert(); _p.applyMatrix4(_m);
  const ePerp = _ep.copy(_e).addScaledVector(_a, -_e.dot(_a)), pPerp = _p.addScaledVector(_a, -_p.dot(_a));
  if (ePerp.lengthSq() > 1e-6 && pPerp.lengthSq() > 1e-6) {
    ePerp.normalize(); pPerp.normalize();
    let phi = Math.acos(Math.max(-1, Math.min(1, ePerp.dot(pPerp))));
    if (_v.crossVectors(ePerp, pPerp).dot(_a) < 0) phi = -phi;
    _q2.setFromAxisAngle(_a, phi); _q.premultiply(_q2);
  }
  _eul.setFromQuaternion(_q, arm.rotation.order);
  const r = arm.rotation;
  r.x += (_eul.x - r.x) * w; r.y += (_eul.y - r.y) * w; r.z += (_eul.z - r.z) * w;
  fore.rotation.x += (bend - fore.rotation.x) * w; fore.rotation.y *= 1 - w; fore.rotation.z *= 1 - w;
}

// world position of the support grip on a gun model
export function gripPoint(model, id, out) {
  const g = GRIP[id] || GRIP.pistol;
  model.updateWorldMatrix(true, false);
  return model.localToWorld(out.set(g[0], g[1], g[2]));
}

// gun hand while aiming: [sideways (+ = body's left), up, out along the aim, recoil travel, elbow out]
export const HAND = { pistol: [-0.03, -0.03, 0.4, 0.12, 0.5], revolver: [-0.03, -0.03, 0.4, 0.16, 0.5], smg: [-0.1, -0.05, 0.3, 0.09, 0.8],
  rifle: [-0.14, -0.06, 0.3, 0.07, 1.1], shotgun: [-0.14, -0.06, 0.3, 0.11, 1.1], sniper: [-0.14, -0.05, 0.29, 0.09, 1.1], rpg: [-0.17, 0.02, 0.16, 0.09, 1.2] };
const _ref = new THREE.Vector3(), _sx = new THREE.Vector3(), _up = new THREE.Vector3(), _ad = new THREE.Vector3(), _gh = new THREE.Vector3(), _pl = new THREE.Vector3();
// the gun hand on the aim line (pistols at arm's length, long guns pulled in to the shoulder), the barrel on the aim
// point, recoil driving the hand back and the muzzle up. `gun` is the group in the gun hand that holds the model.
export function aimGunHand(r, gun, w, aimAt, kick, wt) {
  if (wt <= 0.001) return;
  const H = HAND[w.id] || HAND.pistol;
  r.hips.updateWorldMatrix(true, false);
  _ref.set(0, 0.5, 0).applyMatrix4(r.hips.matrixWorld);
  _sx.set(1, 0, 0).transformDirection(r.hips.matrixWorld); _up.set(0, 1, 0).transformDirection(r.hips.matrixWorld);
  _ad.copy(aimAt).sub(_ref).addScaledVector(_up, -0.15).normalize();
  _gh.copy(_ref).addScaledVector(_sx, H[0]).addScaledVector(_up, H[1] + kick * H[3] * 0.4).addScaledVector(_ad, H[2] - kick * H[3]);
  _pl.copy(_sx).multiplyScalar(-H[4]).add(DOWN).normalize();
  reachArm(r.armL, r.foreL, _gh, _pl, wt);
  wristAim(gun, aimAt, wt, w.id === "pistol" || w.id === "revolver" ? 1 : 1.7);
  gun.rotateX(-(w.flip || 0.4) * kick * wt);   // muzzle flip: the barrel jumps up, more on the heavy guns
  placeGun(gun, handShows(w.id) || w.id);   // R15.6 (mid-swap: the gun the hand holds right now): the gun bends at the wrist in the fist (grip-hands.js), before the other hand goes on it
}
// long guns: the support shoulder rolls forward and in a little (the arms are too short to hold a rifle square-on).
// The gun-hand shoulder is never moved, so it says where the shoulders sit for this build.
export function protract(r, amt) {
  r.armR.position.x = Math.abs(r.armL.position.x) - 0.05 * amt; r.armR.position.z = 0.09 * amt;
}
// the support hand onto world point `target`, elbow down and out
export function supportHand(r, target, wt) {
  r.hips.updateWorldMatrix(true, false);
  _pl.set(1, 0, 0).transformDirection(r.hips.matrixWorld).multiplyScalar(0.7).add(DOWN).normalize();
  reachArm(r.armR, r.foreR, target, _pl, wt);
}
// stage 14.6: a one-handed gun held out on its own (under a canopy, the other hand busy): the arm points from its own
// shoulder along the aim, nearly straight, elbow down and out; recoil drives the hand back and the muzzle up
const _osh = new THREE.Vector3();
export function oneHandAim(r, gun, w, aimAt, kick, wt) {
  if (wt <= 0.001) return;
  const H = HAND[w.id] || HAND.pistol;
  r.armL.updateWorldMatrix(true, false);
  r.armL.getWorldPosition(_osh);
  _ad.copy(aimAt).sub(_osh).normalize();
  _gh.copy(_osh).addScaledVector(_ad, 0.5 - kick * H[3] * 0.8);
  _gh.y += kick * 0.03;
  _sx.set(1, 0, 0).transformDirection(r.hips.matrixWorld);
  _pl.copy(_sx).multiplyScalar(-0.6).add(DOWN).normalize();
  reachArm(r.armL, r.foreL, _gh, _pl, wt);
  wristAim(gun, aimAt, wt, 1.2);
  gun.rotateX(-(w.flip || 0.4) * kick * wt);
  placeGun(gun, handShows(w.id) || w.id);
}
