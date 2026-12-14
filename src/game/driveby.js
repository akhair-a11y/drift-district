// P4: drive-bys.
//  - The driver keeps one hand on the wheel, so only one-handed guns (pistol, revolver, SMG) work from behind the wheel.
//    A two-handed gun is swapped for your best one-handed one as you drive (and handed back when you get out).
//  - Aiming out of your own side, you lean out of the window: the shoulders and gun arm go out past the frame, the legs
//    stay in the footwell. Across the car you lean in a little and shoot through the other window.
//  - The lean is a spring with a little overshoot: you lunge out, settle, get thrown about by the car's cornering and
//    the gun's kick. Passengers lean out of their own window the same way (with any weapon).
//  - Friends see it: the aim angle goes out with your state and their game poses you the same way.
import * as THREE from "three";

export const DRIVEBY = {
  out: 0.16,        // metres the hips slide toward the window at full lean
  lift: 0.05,       // ... and up onto the sill
  tilt: 0.46,       // radians the upper body tips out (pivot at the hips; the legs stay put)
  bikeTilt: 0.35,   // a rider only tips toward the aim (no window)
  far: 0.18,        // lean toward the far window when shooting across the car
  arcOwn: 2.45,     // the driver can swing round to ~140° on their own side ...
  arcFar: 1.95,     // ... and ~112° across the car (not straight back: the seat is in the way)
  twist: 0.38,      // the driver's shoulders turn this far at most (the other hand stays on the wheel)
  K: 70, C: 11,     // spring: ζ ≈ 0.66, a small overshoot, settles in about 0.4 s
  latG: 1.1,        // how much the car's sideways g throws the body
  kick: 2.2,        // a shot pushes you back in a little
};
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
// the aim's angle from the car's nose (+ to the car's left, which is local +x)
export const yawIn = (pos, heading, at) => wrap(Math.atan2(at.x - pos.x, at.z - pos.z) - heading);
// which way an aim angle points out of the car: +1 left (local +x), -1 right, 0 straight ahead / behind
export const sideOf = (yaw) => (Math.abs(Math.sin(yaw)) < 0.12 ? 0 : Math.sign(Math.sin(yaw)));
// the driver can't aim straight back: clamp to the arc for the seat on side `seat` (+1 left, -1 right)
export function clampDriver(yaw, seat) {
  const own = seat >= 0 ? DRIVEBY.arcOwn : DRIVEBY.arcFar, far = seat >= 0 ? DRIVEBY.arcFar : DRIVEBY.arcOwn;
  return Math.max(-far, Math.min(own, yaw));
}
// where the lean is heading for: out of your own window, a little toward the far one, or back in the seat (signed, +x)
export function leanTarget(aiming, yaw, seat, bike) {
  if (!aiming) return 0;
  const s = sideOf(yaw);
  if (bike) return s * Math.min(1, Math.abs(Math.sin(yaw)) * 1.4);
  if (!s) return 0;
  return s === seat || !seat ? s : s * DRIVEBY.far;
}
// one step of the lean spring. st = { l, v, ax, vx, vz } (l signed: + toward local +x); latA = the car's sideways
// acceleration (+x), applied only while you lean (sitting back you're held by the seat)
export function leanStep(st, target, latA, dt) {
  const push = Math.abs(target) > 0.01 ? -latA * DRIVEBY.latG : 0   // 6 m/s² of cornering moves you ~0.1;
  const a = DRIVEBY.K * (target - st.l) - DRIVEBY.C * st.v + push;
  st.v += a * dt; st.l += st.v * dt;
  if (st.l > 1.25) { st.l = 1.25; st.v = Math.min(0, st.v); }
  if (st.l < -1.25) { st.l = -1.25; st.v = Math.max(0, st.v); }
  if (!target && Math.abs(st.l) < 1e-3 && Math.abs(st.v) < 1e-2) { st.l = 0; st.v = 0; }
  return st.l;
}
// a shot: the kick shoves you back in toward the seat
export function leanKick(st, kick) { if (Math.abs(st.l) > 0.05) st.v -= Math.sign(st.l) * kick * DRIVEBY.kick; }
// the car's sideways acceleration (local +x) from its velocity change; st keeps the last velocity
export function latAccel(st, vel, heading, dt) {
  const ax = dt > 0 && st.vx != null ? (vel.x - st.vx) / dt : 0, az = dt > 0 && st.vz != null ? (vel.z - st.vz) / dt : 0;
  st.vx = vel.x; st.vz = vel.z;
  const lat = ax * Math.cos(heading) - az * Math.sin(heading);
  st.ax = (st.ax || 0) + (Math.max(-15, Math.min(15, lat)) - (st.ax || 0)) * Math.min(1, dt * 8);
  return st.ax;
}

const _q = new THREE.Quaternion(), _qh = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _v = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1), _y = new THREE.Vector3(0, 1, 0);
// the legs' rest spots (nothing else moves them, so they're put back every frame before a lean)
export function resetLean(r) {
  for (const L of [r.legL, r.legR]) { if (!L.userData.p0) L.userData.p0 = L.position.clone(); else L.position.copy(L.userData.p0); }
  r.hips.position.x = 0;
}
// pose: tip the upper body out by s (signed, 1 = fully out of the +x window), pivoting at the hips, the hips sliding
// toward the window; the legs are counter-moved so the feet stay in the footwell. Call after the seated pose (and
// after twistSeated) so it works on top of them.
export function leanOut(r, s, bike) {
  resetLean(r);
  const a = Math.min(1.25, Math.abs(s));
  if (a < 1e-3) return;
  const dir = Math.sign(s), dx = bike ? 0 : dir * DRIVEBY.out * a, dy = bike ? 0 : DRIVEBY.lift * a;
  _qh.copy(r.hips.quaternion);
  _q.setFromAxisAngle(_z, -dir * (bike ? DRIVEBY.bikeTilt : DRIVEBY.tilt) * a);   // +z turn tips the top toward -x
  r.hips.quaternion.premultiply(_q);
  r.hips.position.x += dx; r.hips.position.y += dy;
  _qi.copy(r.hips.quaternion).invert();
  for (const L of [r.legL, r.legR]) {
    L.quaternion.premultiply(_qh).premultiply(_qi);                    // Lq' = (QH)^-1 H Lq
    _v.copy(L.position).applyQuaternion(_qh); _v.x -= dx; _v.y -= dy;   // lp' = (QH)^-1 (H lp - dP)
    L.position.copy(_v.applyQuaternion(_qi));
  }
  r.headG.rotation.z += dir * DRIVEBY.tilt * a * 0.5;   // the head stays nearer level
}
// the driver's shoulders turn toward the aim a little (the other hand stays on the wheel)
export function driverTwist(r, yaw, w) {
  const t = Math.max(-DRIVEBY.twist, Math.min(DRIVEBY.twist, yaw * 0.35)) * w;
  if (Math.abs(t) < 1e-4) return;
  r.hips.rotation.y += t;
  _q.setFromAxisAngle(_y, -t);
  r.legL.quaternion.premultiply(_q); r.legR.quaternion.premultiply(_q);
  r.headG.rotation.y += Math.max(-0.8, Math.min(0.8, (yaw - t) * 0.55)) * w;
}

// the player's drive-by state: l/v the lean spring, w how far the gun is up, yaw the aim from the car's nose,
// seat the side you sit on (+1 left, -1 right, 0 a bike), bike whether you're astride one, at the (clamped) aim point
export const DB = { l: 0, v: 0, w: 0, yaw: 0, seat: 1, bike: false, on: false, at: new THREE.Vector3() };
// the driver's gun is out (shown in the hand, aimed out of the window)
export const driveGunUp = () => DB.on && DB.w > 0.05;
