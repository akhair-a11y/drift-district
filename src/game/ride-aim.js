// P5: a passenger (riding in a friend's car or helicopter) turns in the seat and aims.
// Dec 15, 2026 (Abdallah, playing online: "the other player (as passenger) cant rotate other directions and shoot"):
// a passenger aims all the way round again, any direction, out of any window (PASS.full). The Dec 14 limit below
// (own window only) read his earlier message the other way; it stays in the code, off, in case he wants it back.
// Dec 14, 2026 (Abdallah: "In the car, the passenger player still can rotate 360 to aim. Fix that bug."): a passenger
// aims only out of their own side, through their own window (PASS.arcIn..arcOut off the nose, on the seat's side;
// never across the car, through the driver or straight back), with small up / down limits. A bike's pillion has no
// window: either side, but not forward through the rider. clampRideYaw / clampRidePoint do it; the shot, the body
// turn, the camera and what friends see all go through them.
// The upper body twists toward the aim up to TWIST (the legs stay in the footwell), the gun arm reaches the rest,
// the head follows. Friends see the same from the yaw / pitch in my state (23-online.js, 31-online-sync.js).
import * as THREE from "three";

export const TWIST = 2.0;   // radians the body turns in the seat (about 115 degrees, toward your own window); the arm and the lean cover the rest
// the arc a passenger may aim in, radians off the car's nose on their own side; bike pillion: either side past bikeIn
export const PASS = { full: true, arcIn: 0.14, arcOut: 3.0, bikeIn: 0.6, bikeOut: 2.8, pitchDown: -0.5, pitchUp: 0.42 };
export const RA = { w: 0, yaw: 0, pitch: 0, twist: 0 };   // my own: aim weight (0..1), yaw / pitch from the car's nose, body turn

const _q = new THREE.Quaternion(), _y = new THREE.Vector3(0, 1, 0);
export const wrapA = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
export const twistFor = (yaw) => Math.max(-TWIST, Math.min(TWIST, yaw));
// side: +1 = a seat on the car's left (local +x), -1 = right, 0 = a bike's pillion (no window)
export function clampRideYaw(yaw, side) {
  yaw = wrapA(yaw);
  if (PASS.full) return yaw;   // all round (Dec 15)
  if (!side) {   // the pillion: not forward through the rider, not quite straight back
    const s = yaw >= 0 ? 1 : -1, a = Math.abs(yaw);
    return s * Math.max(PASS.bikeIn, Math.min(PASS.bikeOut, a));
  }
  const a = yaw * side;   // + = toward your own window
  if (a >= PASS.arcIn && a <= PASS.arcOut) return yaw;
  if (a > PASS.arcOut || a < -Math.PI / 2) return side * PASS.arcOut;   // behind or across behind: the back edge
  return side * PASS.arcIn;   // ahead or across: the front edge
}
export const clampRidePitch = (p) => Math.max(PASS.pitchDown, Math.min(PASS.pitchUp, p));
// move an aim point into the arc (same distance), seen from pos (the seat) in a car heading `heading`; returns true if moved
export function clampRidePoint(pt, pos, heading, side) {
  const dx = pt.x - pos.x, dz = pt.z - pos.z, d = Math.max(1, Math.hypot(dx, dz));
  const raw = wrapA(Math.atan2(dx, dz) - heading), y = clampRideYaw(raw, side);
  const rp = Math.atan2(pt.y - (pos.y + 1.0), d), p = clampRidePitch(rp);
  if (y === raw && p === rp) return false;
  const h = heading + y;
  pt.set(pos.x + Math.sin(h) * d, pos.y + 1.0 + Math.tan(p) * d, pos.z + Math.cos(h) * d);
  return true;
}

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
