// race handling: gears, nitro, steering/drift (raceLateral), barriers, banking
import * as THREE from "three";
import { wet } from "./03-time-weather.js";
import { car } from "./04-vehicles.js";
import { spawnP } from "./05-player.js";
import { rr2 } from "./07-traffic.js";
import { camShake, set_camShake } from "./10-damage-explosions.js";
import { wrapA } from "./26-race-core.js";
import { TO, TRK, nearestOn } from "./27-race-track.js";
import { raceLocate } from "./28-race-flow.js";

// state owned by this file
export let GEAR_TOP, GEAR_ACC;

export function raceLongitudinal(v, inp, vF, dt) {
  const R = v.rr, fl = R.flats;
  if (R.shiftT > 0) R.shiftT -= dt;
  if (R.od > 0) R.od -= dt;
  const top = GEAR_TOP[R.gear], lo = GEAR_TOP[R.gear - 1];
  if (vF > top * 0.985 && R.gear < 6) { R.gear++; R.shiftT = 0.17; }
  else if (R.gear > 1 && vF < lo * 0.84) { R.gear--; R.shiftT = 0.08; }
  const g = R.gear, gl = GEAR_TOP[g - 1] * 0.8;
  R.rpm = THREE.MathUtils.clamp((Math.abs(vF) - gl) / (GEAR_TOP[g] - gl), 0.08, 1);
  const throttle = inp && inp.f;
  let a = 0;
  const nitro = throttle && inp.nitro && (R.nitro > 0.01 || R.od > 0) && vF > 2;
  if (nitro && R.od <= 0) R.nitro = Math.max(0, R.nitro - 0.24 * dt);
  R.nitro = Math.min(1, R.nitro + 0.012 * dt);
  v.boosting = nitro ? 1 : 0;
  const cap = 1 - 0.12 * fl;
  if (throttle && R.shiftT <= 0 && vF < GEAR_TOP[g] * 1.01 * cap) a += GEAR_ACC[g] * (0.8 + 0.3 * Math.sin(Math.PI * R.rpm)) * (1 - 0.1 * fl);
  if (nitro && vF < 79 * (R.od > 0 ? 1.22 : 1.12) * cap) a += R.od > 0 ? 9.5 : 7.5;
  if (!throttle && inp) a -= Math.sign(vF) * Math.min(1.8, Math.abs(vF) * 2);
  if (inp && inp.b) { if (vF > 0.5) a -= 20 + vF * 0.12; else a -= 6 * Math.max(0, 1 + vF / 12); }
  if (inp && inp.hb) a -= vF * 0.22;
  if (!inp) a -= vF * 3;
  a -= 0.00049 * vF * Math.abs(vF) + vF * (0.004 + 0.015 * fl);
  return a;
}
export function raceLateral(v, inp, vF, vR, dt) {
  const R = v.rr, sp = Math.abs(vF);
  const steerMax = 0.6 / (1 + sp / 30) + 0.07;
  const want = !!inp && sp > 12 && inp.hb;   // drift only on the handbrake: braking into a corner just turns
  const slipA = Math.atan2(vR, Math.max(2, Math.abs(vF)));
  if (want) R.driftK = Math.min(1, R.driftK + dt * 4);
  else if (Math.abs(slipA) < 0.12 || !(inp && inp.f)) R.driftK = Math.max(0, R.driftK - dt * 2.4);
  else R.driftK = Math.max(0, R.driftK - dt * 0.8);
  const aLat = (26 + sp * 0.14) * (1 - 0.15 * wet) * (1 - 0.13 * R.flats) * (inp && inp.b && !inp.hb ? 1.12 : 1);   // braking into a turn tucks the nose in
  let omega = (vF / 2.65) * Math.tan(v.steer * steerMax);
  const cap = aLat / Math.max(5, sp);
  omega = THREE.MathUtils.clamp(omega, -cap, cap);
  if (R.driftK > 0) {
    omega += v.steer * 1.15 * R.driftK;
    if (Math.abs(slipA) > 0.78 && Math.sign(omega) === -Math.sign(vR)) omega *= 0.15;
  }
  // a flat tyre drags its side
  if (R.flats && v.raceSkin) { let pull = 0; for (const w of v.raceSkin.userData.wheels) if (w.flat) pull += w.sx > 0 ? 1 : -1; omega += pull * 0.13 * Math.min(1, sp / 20); }
  if (v.airborne) omega *= 0.25;
  const d = omega * dt, cd = Math.cos(d), sd = Math.sin(d);
  let f1 = vF * cd + vR * sd, r1 = -vF * sd + vR * cd;
  const grip = v.airborne ? 0.3 : THREE.MathUtils.lerp(12 + sp * 0.06, 2.2, R.driftK) * (1 - 0.15 * wet) * (1 - 0.12 * R.flats);
  if (f1 > 1) {
    const spd = Math.hypot(f1, r1), beta = Math.atan2(r1, f1), b2 = beta * Math.exp(-grip * dt);
    const scrub = 1 - Math.min(0.5, Math.abs(beta) * (R.driftK > 0.2 ? 0.22 : 0.6) * dt);
    f1 = spd * Math.cos(b2) * scrub; r1 = spd * Math.sin(b2) * scrub;
  } else r1 *= Math.exp(-12 * dt);
  if (Math.abs(slipA) > 0.14 && sp > 14) R.nitro = Math.min(1, R.nitro + 0.2 * dt * Math.min(1, Math.abs(slipA) * 3));
  return { omega, vF: f1, vR: r1, steerA: v.steer * steerMax };
}
// ground under a racing car (the road's elevation + banking, or the river below a jump)
export function raceGround(v) {
  const q = raceLocate(v);
  v.rr.q = q;
  const R = v.rr, hd = Math.atan2(q.P.tx[q.i], q.P.tz[q.i]), rel = Math.cos(v.heading - hd);
  R.slopeT = Math.atan(q.slope * rel);
  R.bankT = Math.atan(q.P.B[q.i]) * rel;
  return q.ground;
}
export function raceBarrier(v) {
  const R = v.rr, q = R.q || raceLocate(v);
  if (q.P.gap[q.i]) return;                 // over the river: nothing to hit
  const P = q.P, lim = P.bar - v.halfW - 0.15;
  // inside another path's corridor (a junction)? then there's no wall here
  if (Math.abs(q.lat) <= lim) return;
  for (const Q of TRK.paths) {
    if (Q === P) continue;
    const o = nearestOn(Q, v.pos.x - TO.x, v.pos.z - TO.z, -1);
    if (!Q.closed && (o.i === 0 && o.along < -1 || o.i === Q.N - 1 && o.along > 1)) continue;
    if (Math.abs(o.lat) <= Q.bar - v.halfW - 0.15 && !Q.gap[o.i]) return;
  }
  const sg = Math.sign(q.lat), nx = q.rx * sg, nz = q.rz * sg, pen = Math.abs(q.lat) - lim;
  v.pos.x -= nx * pen; v.pos.z -= nz * pen;
  const vn = v.vel.x * nx + v.vel.z * nz;
  if (vn > 0) {
    v.vel.x -= nx * vn * 1.2; v.vel.z -= nz * vn * 1.2;
    v.vel.multiplyScalar(1 - Math.min(0.3, vn * 0.018));
    const th = Math.atan2(P.tx[q.i], P.tz[q.i]);
    const dh = wrapA(th - v.heading);
    if (Math.abs(dh) < 1.2) v.heading += dh * Math.min(1, vn * 0.05);
    if (v === car) set_camShake(Math.max(camShake, Math.min(0.3, vn * 0.015)));
    for (let k = 0; k < Math.min(14, 3 + vn); k++)
      spawnP(v.pos.x + nx * v.halfW, v.pos.y + 0.5, v.pos.z + nz * v.halfW, v.vel.x * 0.4 + rr2(-3, 3), rr2(1, 4), v.vel.z * 0.4 + rr2(-3, 3), rr2(0.08, 0.16), 0.35, Math.random() < 0.6 ? 0xffc04a : 0xffffff, 1);
  } else if (v.vel.length() > 20 && Math.random() < 0.5) {
    spawnP(v.pos.x + nx * v.halfW, v.pos.y + 0.4, v.pos.z + nz * v.halfW, v.vel.x * 0.5, rr2(0.5, 2), v.vel.z * 0.5, 0.1, 0.25, 0xffc04a, 1);
  }
}
// pitch / roll the whole car with the road (and nose-down through the air)
export function racePose(v, dt) {
  const R = v.rr;
  let pT = -(R.slopeT || 0), rT = R.bankT || 0;
  if (v.airborne) { const sp = Math.max(5, v.vel.length()); pT = THREE.MathUtils.clamp(-Math.atan2(v.vy, sp) * 0.7, -0.5, 0.5); rT = R.roll * 0.98; }
  R.pitch += (pT - R.pitch) * Math.min(1, (v.airborne ? 3 : 10) * dt);
  R.roll += (rT - R.roll) * Math.min(1, 8 * dt);
  v.group.rotation.set(R.pitch, v.heading, R.roll, "YXZ");
}

export function init() {
  /* ---------- race handling: gears, nitro, drifts, barriers, banking (only on the raceway) ---------- */
  GEAR_TOP = [0, 15, 26, 38, 51, 64, 79];
  GEAR_ACC = [0, 10.5, 8.8, 7.2, 6.0, 5.0, 4.2];
}
