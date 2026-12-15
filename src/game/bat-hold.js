// R15.7 the bat in two hands (Sir: "make the baseball bat a two handed weapon", "proper animations"). Both hands on
// the handle, the gun hand under the other. The bat and the hands follow key poses in the hips' space:
//   carry: resting back over the gun-hand shoulder; guard: up and ready by the shoulder;
//   swing: load behind the head, round level through the front (the hit), follow through over the other shoulder.
// The arms reach the bat's two grips (gun-hold.js reachArm) and the fists close on it (grip-hands.js). Used for you
// and for friends (31-online-sync.js), from the same attack clock as the hit.
import * as THREE from "three";
import { reachArm } from "./gun-hold.js";
import { fistWrist, gripSupWrist } from "./grip-hands.js";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// hips space: +z forward, +x the character's left, y up (shoulders at about y 0.5). H: the hands' middle on the
// handle (gun space origin); D: the bat's direction (gun +z, the barrel).
const POSE = {
  carry: { H: V(-0.01, 0.22, 0.25), D: V(-0.28, 0.72, -0.62) },
  fpCarry: { H: V(-0.16, 0.36, 0.4), D: V(-0.5, 0.55, 0.67) },   // first person: up in front of the gun-hand side, in view
  guard: { H: V(-0.17, 0.36, 0.14), D: V(0.05, 1, -0.3) },
  load: { H: V(-0.24, 0.42, 0.02), D: V(0.15, 0.55, -0.85) },
  round: { H: V(-0.16, 0.26, 0.24), D: V(-0.92, 0.12, 0.3) },
  hit: { H: V(0.02, 0.22, 0.3), D: V(0.05, -0.02, 1) },
  through: { H: V(0.14, 0.27, 0.26), D: V(0.95, 0.15, 0.2) },
  finish: { H: V(0.2, 0.38, 0.06), D: V(0.45, 0.55, -0.7) },
};
for (const k in POSE) POSE[k].D.normalize();
// the swing's keys, in seconds from the start (written with the hit at 0.27 s of 0.62; batKey stretches them)
const SWING = [[0, "guard"], [0.18, "load"], [0.235, "round"], [0.27, "hit"], [0.33, "through"], [0.5, "finish"], [0.62, "guard"]];
const AT = 0.27, DUR = 0.62;
const ease = (k) => k * k * (3 - 2 * k);

const _H = new THREE.Vector3(), _D = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _y = new THREE.Vector3(), _x = new THREE.Vector3(), _m = new THREE.Matrix4(), _mi = new THREE.Matrix4();
const _sh = new THREE.Vector3(), _w = new THREE.Vector3(), _t = new THREE.Vector3(), _pole = new THREE.Vector3();
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 0, 1);
const _dq = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);

function mix(a, b, k, H, D) {   // between two key poses
  H.lerpVectors(POSE[a].H, POSE[b].H, k);
  _q1.setFromUnitVectors(_up, POSE[a].D); _q2.setFromUnitVectors(_up, POSE[b].D);
  _q1.slerp(_q2, k);
  D.copy(_up).applyQuaternion(_q1);
}
/** the pose at this moment: atkT = seconds into a swing (or null), guard = 0..1 how far up into the guard */
export function batKey(atkT, guard, H, D, at = AT, dur = DUR, fp = false) {
  if (atkT != null && atkT >= 0) {
    // the keys are written for a 0.27 s hit in a 0.62 s swing: stretch them to the move's own (melee-feel.js TIMING)
    const t = Math.min(atkT < at ? atkT * (AT / at) : AT + (atkT - at) * ((DUR - AT) / Math.max(0.01, dur - at)), DUR);
    let i = 0;
    while (i < SWING.length - 2 && t > SWING[i + 1][0]) i++;
    const [t0, a] = SWING[i], [t1, b] = SWING[i + 1];
    mix(a, b, ease(Math.min(1, Math.max(0, (t - t0) / (t1 - t0)))), H, D);
    return;
  }
  mix(fp ? "fpCarry" : "carry", "guard", ease(Math.min(1, Math.max(0, guard))), H, D);
}

// reachArm puts the forearm's end (the palm, 5 cm past the wrist) on a point: aim it 5 cm on along the forearm from
// the wrist we want, and once more with the forearm's new line, so the wrist itself lands on the handle
const _fd = new THREE.Vector3(), _fe = new THREE.Vector3();
function reachWrist(arm, fore, sh, wr, pole, w) {
  _t.subVectors(wr, sh).normalize().multiplyScalar(0.05).add(wr);
  for (let i = 0; i < 3; i++) {
    reachArm(arm, fore, _t, pole, w);
    fore.updateWorldMatrix(true, false);
    fore.localToWorld(_fe.set(0, -0.2, 0)); fore.localToWorld(_fd.set(0, -0.25, 0));
    _fd.sub(_fe).normalize();
    _t.copy(wr).addScaledVector(_fd, 0.05);
  }
}
/**
 * Pose a rig holding the bat: r the rig, gun the group in its gun hand (the bat model inside), atkT / guard as
 * batKey, w 0..1 how much (blends from the arms' own pose), at / dur the swing's hit and length, fp: you see it
 * from your own eyes (carried in view, not over the shoulder). Call after the arms are posed and before the hands
 * close (grip-hands.js stepGripHands).
 */
export function batArms(r, gun, atkT, guard, w = 1, at = AT, dur = DUR, fp = false) {
  if (w <= 0.001) return;
  batKey(atkT, guard, _H, _D, at, dur, fp);
  // the keys face where you face, not where the hips have twisted to: the swing's turn (attackTwist) carries the
  // shoulders round, the bat stays on its line (level and straight ahead at the hit), the hands half way
  const yw = r.hips.rotation.y;
  _D.applyAxisAngle(_Y, -yw); _H.applyAxisAngle(_Y, -yw * 0.5);
  r.hips.updateWorldMatrix(true, false);
  _H.applyMatrix4(r.hips.matrixWorld);
  _D.transformDirection(r.hips.matrixWorld);
  // the bat's frame in the world: +z along the barrel, +y back toward the gun-hand shoulder (the wrists' side)
  r.armL.getWorldPosition(_sh);
  _y.subVectors(_sh, _H).addScaledVector(_D, -_sh.clone().sub(_H).dot(_D));
  if (_y.lengthSq() < 1e-6) _y.set(0, 1, 0);
  _y.normalize();
  _x.crossVectors(_y, _D).normalize();
  _m.makeBasis(_x, _y, _D).setPosition(_H);
  // the gun hand: its fist's wrist, reached by the forearm's end (the palm a little past the wrist)
  const fw = fistWrist("bat"), sw = gripSupWrist("bat");
  if (!fw || !sw) return;
  _w.copy(fw).applyMatrix4(_m);
  _pole.set(-1, -1.2, -0.2).transformDirection(r.hips.matrixWorld);
  reachWrist(r.armL, r.foreL, _sh, _w, _pole, w);
  // the bat sits in the gun hand where the pose puts it (the fist bends at the wrist to meet the forearm)
  r.foreL.updateWorldMatrix(true, false);
  _mi.copy(r.foreL.matrixWorld).invert().multiply(_m);
  _mi.decompose(_p, _q, _s);
  if (w >= 0.999) { gun.position.copy(_p); gun.quaternion.copy(_q); }
  else { gun.position.lerp(_p, w); gun.quaternion.slerp(_q, w); }
  // the other hand: its wrist above the gun hand on the handle
  r.armR.getWorldPosition(_a);
  _b.copy(sw).applyMatrix4(_m);
  _pole.set(1, -1.2, -0.2).transformDirection(r.hips.matrixWorld);
  reachWrist(r.armR, r.foreR, _a, _b, _pole, w);
}
/** where the barrel's end is in the world now (for trails or tests) */
export function batTip(gun, out) {
  const m = gun.userData && gun.userData.muzzle;
  return m ? m.getWorldPosition(out) : gun.getWorldPosition(out);
}
