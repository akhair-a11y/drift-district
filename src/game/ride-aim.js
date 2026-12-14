// P5: a passenger (riding in a friend's car or helicopter) turns in the seat and aims all the way round.
// The upper body twists toward the aim up to TWIST (the legs stay in the footwell), the gun arm reaches the rest,
// the head follows. Friends see the same from the yaw / pitch in my state (23-online.js, 31-online-sync.js).
import * as THREE from "three";

export const TWIST = 2.5;   // radians the body turns in the seat (about 145 degrees: you turn round to shoot back); the arm covers the rest
export const RA = { w: 0, yaw: 0, pitch: 0, twist: 0 };   // my own: aim weight (0..1), yaw / pitch from the car's nose, body turn

const _q = new THREE.Quaternion(), _y = new THREE.Vector3(0, 1, 0);
export const wrapA = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
export const twistFor = (yaw) => Math.max(-TWIST, Math.min(TWIST, yaw));

// every frame while riding: aiming (aimAt is the aim point, or null) eases the weight in, otherwise out
export function rideAimStep(pos, heading, aimAt, dt) {
  const on = !!aimAt;
  if (on) {
    RA.yaw = wrapA(Math.atan2(aimAt.x - pos.x, aimAt.z - pos.z) - heading);
    RA.pitch = Math.atan2(aimAt.y - (pos.y + 1.0), Math.max(1, Math.hypot(aimAt.x - pos.x, aimAt.z - pos.z)));
  }
  // the body turn follows the aim quickly but doesn't snap through 180 degrees
  const tgt = on ? twistFor(RA.yaw) : 0;
  RA.twist += (tgt - RA.twist) * Math.min(1, 9 * dt);
  RA.w += ((on ? 1 : 0) - RA.w) * Math.min(1, 10 * dt);
  return RA;
}
// pose: twist the hips (torso, arms, head ride on them) by `twist`, and undo it on the legs so they stay put
export function twistSeated(r, twist, yaw, w) {
  if (w <= 0.001) return;
  const t = twist * w;
  r.hips.rotation.y += t;
  _q.setFromAxisAngle(_y, -t);
  r.legL.quaternion.premultiply(_q); r.legR.quaternion.premultiply(_q);
  r.headG.rotation.y += Math.max(-0.7, Math.min(0.7, (yaw - twist) * 0.6)) * w;   // eyes the rest of the way
}
