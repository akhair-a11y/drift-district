// helicopter flight + car physics (simVehicle)
import * as THREE from "three";
import { breakHydrant } from "./street-dress.js";
import { netDirect } from "./23-online.js";
import { net, online, rr } from "./00-scene.js";
import { HALF, PLAY, _cnx, _cnz, circlePush, nearColliders, sweepPush } from "./01-city-layout.js";
import { groundHeightAt, landHeightAt } from "./02-city-build.js";
import { terrainAt } from "./terrain.js";
import { groundTilt, heliRest } from "./ground-tilt.js";
import { wet } from "./03-time-weather.js";
import { car } from "./04-vehicles.js";
import { spawnP } from "./05-player.js";
import { dropSkid } from "./06-skids-input.js";
import { rr2 } from "./07-traffic.js";
import { crashDmg, damageVehicle, simNow } from "./10-damage-explosions.js";
import { heliRotorFx, heliSwingPose } from "./heli-model.js";
import { raceSkinTick } from "./26-race-core.js";
import { raceBarrier, raceGround, raceLateral, raceLongitudinal, racePose } from "./29-race-physics.js";
import { NEWMAP } from "./map-mode.js";
import { coastPush } from "./world-edge.js";
import { foldWheels, floats, wheelWake } from "./float-wheels.js";
import { vehicleWater, waterAt } from "./water.js";

// state owned by this file
export let fwd, right, tmpV, tmpV2, _cp, G, playerInp;

// one vehicle's physics + presentation. `inp` is the player's keys, the police AI,
// or null (nobody driving: brakes on, still collides so traffic can shunt it).
// Shift + A / D in the helicopter: top yaw rate of the tail swing (rad/s)
export const HELI_SWING = 3.8;
const _hr = { p: 0, r: 0, l: 0 };
const HELI_R = 2.4;   // the heli's collision circle (body and rotor hub)
const HELI_H = 2.8;   // rotor height over the heli's position: a roof slab higher than that is out of reach
function heliDepth(x, z, c) {   // how far the heli circle at x,z sinks into collider c (0 when apart)
  const dx = x - THREE.MathUtils.clamp(x, c.x0, c.x1), dz = z - THREE.MathUtils.clamp(z, c.z0, c.z1);
  if (dx === 0 && dz === 0) return HELI_R + Math.min(x - c.x0, c.x1 - x, z - c.z0, c.z1 - z);
  return Math.max(0, HELI_R - Math.hypot(dx, dz));
}
function heliOverlap(x, z, y) {   // deepest overlap with any wall the heli is below the roofline of
  let d = 0;
  for (const c of nearColliders(x, z, 4)) if (y <= c.h - 0.3 && !(y + HELI_H < c.y0)) d = Math.max(d, heliDepth(x, z, c));
  return d;
}
export function simHeli(v, dt, inp) {
  const pilot = !!inp && !v.wreck && v.health > 0;
  v.spool = THREE.MathUtils.clamp(v.spool + (pilot ? 0.5 : -0.22) * dt, 0, 1);
  const sp = v.spool, lift = sp > 0.6;
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  let thr = 0, yaw = 0, climb = 0, swing = 0;
  if (pilot) {
    thr = THREE.MathUtils.clamp((inp.f ? 1 : 0) - (inp.b ? 1 : 0) + (inp.mthr || 0), -1, 1); yaw = inp.steer;
    swing = inp.swing || 0;   // Shift + A / D: swing the tail round (Shift alone still descends)
    climb = (inp.hb ? 1 : 0) - (inp.nitro && !swing ? 1 : 0);
  }
  let g = landHeightAt(v.pos.x, v.pos.z, v.pos.y);
  const grounded = v.pos.y <= g + 0.05;
  // yaw: A / D turn at 1.55 rad/s straight away, as before. Shift + A / D is a pedal turn: the tail rotor kicks the
  // tail round at up to 3.8 rad/s (about 220° a second); it takes a moment to spin up and runs on a little after you let go
  v.yawV = v.yawV || 0;
  const yawT = swing ? swing * HELI_SWING : yaw * 1.55;
  if (lift && (!grounded || climb > 0)) {
    if (swing) v.yawV += (yawT - v.yawV) * Math.min(1, 4.5 * dt);
    else if (Math.abs(v.yawV) > 1.56) v.yawV += (yawT - v.yawV) * Math.min(1, 3 * dt);   // run-on after a swing
    else v.yawV = yawT;
  } else v.yawV = 0;
  v.heading += v.yawV * dt;
  // how hard the tail is swinging, -1..1 (0 for normal turns): drives the slide, the bank and the tail kick, and goes online
  const swK = Math.abs(v.yawV) > 1.56 ? Math.sign(v.yawV) * Math.min(1, (Math.abs(v.yawV) - 1.55) / (HELI_SWING - 1.55)) : 0;
  v.swingK = swK;
  if (!grounded) {
    v.vel.x += fx * thr * 15 * dt; v.vel.z += fz * thr * 15 * dt;
    // while the tail swings the heli keeps sliding the way it was going (the nose turns, the momentum doesn't), and the
    // sideways airflow bleeds a little speed
    const drag = Math.exp(-(0.55 + 0.25 * Math.abs(swK)) * dt); v.vel.x *= drag; v.vel.z *= drag;
    const hs = Math.hypot(v.vel.x, v.vel.z);
    if (hs > v.spec.maxSpd) { v.vel.x *= v.spec.maxSpd / hs; v.vel.z *= v.spec.maxSpd / hs; }
  } else { const f = Math.exp(-5 * dt); v.vel.x *= f; v.vel.z *= f; }
  // collective: the longer you hold climb / descend, the harder it pulls (up to full), it eases back to hover when you let go
  v.coll = v.coll || 0;
  if (climb !== 0) v.coll = THREE.MathUtils.clamp(v.coll + climb * (Math.sign(v.coll) === -climb ? 2.6 : 0.7) * dt, -1, 1);
  else v.coll *= Math.exp(-3.5 * dt);
  if (lift) {
    if (climb === 0 && Math.abs(v.coll) < 0.08) v.vy *= Math.exp(-1.5 * dt);        // auto-hover: vertical speed bleeds off
    else v.vy += ((v.coll > 0 ? v.coll * 11 : v.coll * 14) - v.vy * Math.abs(v.vy) * (v.vy > 0 ? 0.045 : 0.022)) * dt;   // thrust vs drag: ~15 m/s up, ~25 m/s down at full
  } else v.vy -= 9.8 * (1 - sp * 0.8) * dt;            // no pilot / dying engine: it sinks, the rotor slows the fall
  v.vy = THREE.MathUtils.clamp(v.vy, -32, 16);
  if (v.pos.y > 170 && v.vy > 0) v.vy = 0;             // service ceiling
  const hx0 = v.pos.x, hz0 = v.pos.z, hy0 = v.pos.y;
  v.pos.x += v.vel.x * dt; v.pos.z += v.vel.z * dt; v.pos.y += v.vy * dt;
  // (41.1: the sea grew 700 m south and east: a helicopter reaches it too, out to the play area's edge there)
  v.pos.x = THREE.MathUtils.clamp(v.pos.x, -HALF - 150, Math.max(HALF + 150, PLAY.x1 - 10));
  v.pos.z = THREE.MathUtils.clamp(v.pos.z, -HALF - 150, Math.max(HALF + 150, PLAY.z1 - 10));
  const hMove = Math.hypot(v.pos.x - hx0, v.pos.z - hz0);
  // sinking past the top of a wall the rotor circle is over: it stops there instead of dropping down around it
  // (going down between two rails or beside a low wall used to sink it into them)
  if (v.pos.y < hy0) for (const c of nearColliders(v.pos.x, v.pos.z, 4 + hMove)) {
    const top = c.h - 0.3;
    if (hy0 < top || v.pos.y >= top) continue;   // (a roof slab over a hollow building too: addRoofOf)
    if (heliDepth(v.pos.x, v.pos.z, c) <= 0.01) continue;
    if (v.vy < -7) damageVehicle(v, (-v.vy - 7) * 5, v.pos.x, v.pos.z);
    v.pos.y = top + 0.001; v.vy = Math.max(0, v.vy);
  }
  for (let pass = 0; pass < 3; pass++) {   // buildings: below the roofline you hit the walls (more passes: a push out
    // of one wall can land the rotor circle in the next one, in a gap narrower than the heli)
    let moved = false;
    for (const c of nearColliders(v.pos.x, v.pos.z, 4 + (pass ? 0 : hMove))) {
      if (v.pos.y > c.h - 0.3 || v.pos.y + HELI_H < c.y0) continue;   // over it, or under a roof slab
      if (pass && heliDepth(v.pos.x, v.pos.z, c) <= 0.01) continue;
      const hit = pass ? circlePush(v.pos, v.vel, c, HELI_R, 0.3) : sweepPush(v.pos, v.vel, c, HELI_R, 0.3, hx0, hz0);   // first along the path flown this frame (QA walls)
      moved = true;
      if (hit > 3) damageVehicle(v, (hit - 3) * 2.5, v.pos.x - _cnx * HELI_R, v.pos.z - _cnz * HELI_R);
    }
    if (!moved) break;
  }
  // still wedged (the gap is narrower than the heli): it doesn't squeeze in, it stays where it was this frame,
  // and at this frame's start height too when only that kept it over a low wall (sinking into a gap between a wall
  // and a low box used to wedge it 0.3 m into the box: QA walls, seed 7)
  const dNow = heliOverlap(v.pos.x, v.pos.z, v.pos.y);
  if (dNow > 0.05) {
    const dA = heliOverlap(hx0, hz0, v.pos.y), dB = v.pos.y < hy0 ? heliOverlap(hx0, hz0, hy0) : dA;
    if (Math.min(dA, dB) < dNow) {
      v.pos.x = hx0; v.pos.z = hz0; v.vel.x *= -0.2; v.vel.z *= -0.2;
      if (dB < dA) { v.pos.y = hy0; v.vy = Math.max(0, v.vy); }
    }
  }
  g = landHeightAt(v.pos.x, v.pos.z, v.pos.y);
  if (v.pos.y <= g) {
    if (v.vy < -7) damageVehicle(v, (-v.vy - 7) * 5, v.pos.x, v.pos.z);   // a hard landing
    v.pos.y = g; v.vy = Math.max(0, v.vy);
  }
  v.airborne = v.pos.y > g + 0.3;
  // on the ground it rests on its skids, tilted to the slope and raised over a dip (ground-tilt.js heliRest; Dec 15:
  // it used to stand level with its uphill skid buried in the hillside)
  const rest = v.pos.y <= g + 0.05 ? heliRest(v, _hr, landHeightAt) : null;
  const pitchT = rest ? rest.p : v.airborne ? thr * 0.2 - THREE.MathUtils.clamp(v.vy * 0.004, -0.06, 0.06) + Math.abs(swK) * 0.06 : 0;
  const rollT = rest ? rest.r : v.airborne ? (swing ? 0 : yaw) * -0.18 - swK * 0.16 : 0;   // a swing banks it into the turn, nose dipping
  const kT = rest ? 8 : 3;
  v.pitch += (pitchT - v.pitch) * Math.min(1, kT * dt);
  v.roll += (rollT - v.roll) * Math.min(1, kT * dt);
  v.restL = (v.restL || 0) + ((rest ? rest.l : 0) - (v.restL || 0)) * Math.min(1, 8 * dt);
  v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
  if (v.restL > 0.002) v.group.position.y += v.restL;
  heliSwingPose(v, swK, dt);
  v.body.rotation.set(v.pitch, v.tailKick, v.roll);
  v.rotor.rotation.y += sp * 30 * dt;
  v.tailRotor.rotation.x += sp * (42 + 70 * Math.abs(swK)) * dt;   // the tail rotor works hard in a swing
  if (v.heliParts) heliRotorFx(v.heliParts, sp, simNow);   // blades blur into a disc at speed, beacons flash
  if (sp > 0.5 && v.pos.y - g < 10 && Math.random() < dt * 25)   // rotor wash kicks up dust
    spawnP(v.pos.x + rr2(-4, 4), g + 0.2, v.pos.z + rr2(-4, 4), rr2(-3, 3), rr2(0.2, 1), rr2(-3, 3), rr2(0.25, 0.5), 0.8, 0xb9a184, 0.6);
  return false;
}
// the circles a vehicle meets walls with, as [sideways, along, radius] from its centre: a row down the middle close
// enough that a long body (a bus) has no gaps along its sides, and for cars and bigger a small one at each corner, so
// a corner can't sink into a wall when you hit it at an angle or scrape along it (QA walls, Dec 14; the three middle
// circles alone let a car corner go ~0.35 m and a bus's side ~0.9 m into a wall)
const _circ = new Map();
export function bodyCircles(v, R, off) {
  const key = v.halfW * 1000 + v.halfL + (v.isBike ? 0.5 : 0);
  let a = _circ.get(key);
  if (a) return a;
  a = [];
  const n = off > 0.05 ? Math.max(2, Math.ceil((2 * off) / (R * 0.9))) : 0;
  if (!n) a.push([0, 0, R]);
  else for (let i = 0; i <= n; i++) a.push([0, -off + (2 * off * i) / n, R]);
  if (!v.isBike && v.halfW > 0.6) {
    const rc = 0.6, lat = v.halfW + 0.2 - rc, along = v.halfL - Math.sqrt(0.4 * rc - 0.04);   // reaches the corner, 0.2 m to the side like R
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.push([sx * lat, sz * along, rc]);
  }
  _circ.set(key, a);
  return a;
}
// move x toward target at `rate` per second
const approach = (x, target, rate, dt) => (x < target ? Math.min(target, x + rate * dt) : Math.max(target, x - rate * dt));
// how hard (m/s²) the tyres can turn the car you drive: from its grip, less for heavy vehicles
const FAST = 27.8;   // 100 km/h
export const latGrip = (sp) => Math.min(18, (sp.grip * 1.7) / Math.max(1, Math.sqrt(sp.mass)));
const hydrantProbe = new THREE.Vector3();
export function simVehicle(v, dt, inp) {
  const float = floats(v);
  if (float || v.floatOn || v.fold) foldWheels(v, dt, float);
  if (float) v.flooded = false;
  const sp = v.spec;
  const steerTarget = inp ? inp.steer : 0;
  const you = v === car && !v.racing;   // stage 13.1 driving feel: the car you drive outside races (AI, police and races keep theirs)
  const rate = v.racing ? (steerTarget === 0 ? 8 : 6.5) : (steerTarget === 0 ? 6.5 : 5.0) * (v.isBike ? 0.6 : 1);   // bars turn gently, no twitch (Dec 14: big vehicles turn their wheel as quick as before stage 13 again)
  v.steer += THREE.MathUtils.clamp(steerTarget - v.steer, -rate * dt, rate * dt);
  if (!inp && !v.airborne && v.vel.lengthSq() < 1e-4) {
    v.vel.set(0, 0, 0);
    v.group.position.copy(v.pos);
    if (v.racing || v.motorFloor) v.group.rotation.y = v.heading; else groundTilt(v, dt, false);   // parked on a ramp: stays tilted
    if (v.isBike) {   // parked bike rests on its kickstand (or lies where it fell)
      v.roll += ((v.fallen ? 1.45 : 0.17) - v.roll) * Math.min(1, 6 * dt);
      v.pitch *= 0.9; v.wheelie = 0;
      v.body.rotation.z = v.roll; v.body.rotation.x = v.pitch; v.body.position.y = 0;
    }
    v.tailMat.emissiveIntensity = v.wreck ? 0 : 0.8;
    return false;
  }
  fwd.set(Math.sin(v.heading), 0, Math.cos(v.heading));
  right.set(Math.cos(v.heading), 0, -Math.sin(v.heading));
  let vF = v.vel.dot(fwd);
  let vR = v.vel.dot(right);
  const speed = Math.abs(vF);
  const hb = !!(inp && inp.hb);
  // a damaged engine loses power; a dead one gives none
  const eff = v.wreck || v.health <= 0 || v.flooded ? 0 : v.health < 50 ? 0.45 + (0.55 * v.health) / 50 : 1;

  /* --- longitudinal forces (real-world ballpark: m/s²) --- */
  let aF = 0;
  if (v.racing) aF = raceLongitudinal(v, inp, vF, dt);
  else if (!v.airborne) {
    const throttle = inp && inp.f && eff > 0;
    // nitro (garage upgrade): hold Shift for a burst of extra push and top speed
    let boost = 0;
    if (throttle && inp.nitro && v.mods.nitro && v.nitroFuel > 0.02) { boost = 1; v.nitroFuel = Math.max(0, v.nitroFuel - 0.2 * dt); }
    else if (v.mods.nitro) v.nitroFuel = Math.min(1, v.nitroFuel + 0.06 * dt);
    v.boosting = boost;
    // your throttle and brake build up over a few frames (no lurch), and let go a little faster
    const thr = you ? (v.thrS = approach(v.thrS || 0, throttle ? 1 : 0, throttle ? 7 : 12, dt)) : throttle ? 1 : 0;
    const brk = you ? (v.brkS = approach(v.brkS || 0, inp && inp.b ? 1 : 0, inp && inp.b ? 14 : 20, dt)) : 1;
    if (thr > 0) aF += thr * (sp.engine * eff * Math.max(0, 1 - vF / (sp.maxSpd * (1 + 0.35 * boost))) + boost * sp.engine * 0.9);
    if (!throttle && inp) aF -= Math.sign(vF) * Math.min(1.1, Math.abs(vF) * 2);   // engine braking
    if (inp && inp.b) {
      // brakes: strong bite straight away, plus extra at speed (more pad force, ABS keeps it straight);
      // the heavier the vehicle you drive, the longer it takes to stop
      if (vF > 0.5) aF -= (sp.brake * 1.6 + vF * 0.25) * (you ? brk / Math.max(1, sp.mass ** 0.75) : 1);
      else if (eff > 0) aF -= 4.5 * Math.max(0, 1 + vF / 8);               // reverse up to ~8 m/s
    }
    if (hb) aF -= vF * 1.1;                     // handbrake scrubs speed
    if (!inp) aF -= vF * 3.0;                   // nobody driving: brakes on
    aF -= vF * 0.04;                            // rolling resistance
    aF -= 0.0011 * vF * speed;                  // aero drag
  }
  const braking = !!(inp && inp.b && !v.airborne && vF > 0.5);
  vF += aF * dt;
  if (braking && vF < 0) vF = 0;                // brakes stop the car; they don't fling it into reverse

  /* --- steering / yaw (bicycle-ish, speed-scaled) --- */
  const steerFactor = 1 / (1 + Math.pow(speed / (v.isBike ? 18 : 24), 1.6));   // bikes calm right down at speed
  let steerAngle = v.steer * sp.steer * steerFactor;
  let omega;
  if (v.racing) {
    const rl = raceLateral(v, inp, vF, vR, dt);
    omega = rl.omega; vF = rl.vF; vR = rl.vR; steerAngle = rl.steerA;
    v.heading += omega * dt;
  } else {
  omega = (vF / sp.wb) * Math.tan(steerAngle);
  if (v.isTank && inp && !v.airborne && eff > 0) omega += v.steer * 0.85 * Math.max(0, 1 - speed / 7);   // stage 25: a tank turns on the spot (its tracks run opposite ways)
  if (hb) omega *= 1.45;                        // kick the rear out
  if (you && Math.abs(vF) > FAST) {
    // Dec 14: up to 100 km/h your car turns exactly as quick as before stage 13 (the stage 13 grip cap made the steering
    // stiff). Only above 100 km/h does full lock stop growing the sideways g: the turn rate a full lock gives at
    // 100 km/h, scaled down with speed from there.
    const cap = (FAST / Math.abs(vF)) * (FAST / sp.wb) * Math.tan(sp.steer / (1 + Math.pow(FAST / (v.isBike ? 18 : 24), 1.6))) * (hb ? 1.45 : 1);
    omega = THREE.MathUtils.clamp(omega, -cap, cap);
  }
  if (v.airborne) omega *= 0.15;
  v.heading += omega * dt;

  /* --- lateral grip (the drift model); rain costs grip --- */
  if (you) {
    // your car keeps moving the way it was going while the body turns, and the tyres pull the slide back in:
    // a real handbrake slide, with the grip coming back over a moment after you let go (no snap)
    v.gripK = approach(v.gripK ?? 1, hb ? 0 : 1, hb ? 8 : 3, dt);
    const gN = sp.grip * 1.6 * (1 - 0.3 * wet), gH = sp.hbGrip * (1 - 0.15 * wet);
    const grip = v.airborne ? 0 : gH + (gN - gH) * v.gripK;
    const vF0 = vF, vR0 = vR;
    v.vel.copy(fwd).multiplyScalar(vF).addScaledVector(right, vR);   // world velocity (old frame)
    fwd.set(Math.sin(v.heading), 0, Math.cos(v.heading));
    right.set(Math.cos(v.heading), 0, -Math.sin(v.heading));
    vF = v.vel.dot(fwd); vR = v.vel.dot(right) * Math.exp(-grip * dt);
    // at walking and parking speeds the tyres don't slide: the car goes where its wheels point (tight ramps, garages);
    // the slide builds in from about 10 km/h, and always during and just after a handbrake turn
    const slide = Math.max(1 - v.gripK, THREE.MathUtils.clamp((Math.abs(vF0) - 3) / 7, 0, 1));
    if (slide < 1) { const vRc = vR0 * Math.exp(-grip * dt); vF = vF0 + (vF - vF0) * slide; vR = vRc + (vR - vRc) * slide; }
    if (braking && !hb) vR *= Math.exp(-3 * dt);
  } else {
  const grip = v.airborne ? 0 : hb ? sp.hbGrip * (1 - 0.15 * wet) : sp.grip * (1 - 0.3 * wet);
  vR *= Math.exp(-grip * dt);
  if (braking && !hb) vR *= Math.exp(-3 * dt);   // a straight-line stop settles the slide instead of skating
  }
  }
  fwd.set(Math.sin(v.heading), 0, Math.cos(v.heading));
  right.set(Math.cos(v.heading), 0, -Math.sin(v.heading));
  v.vel.copy(fwd).multiplyScalar(vF).addScaledVector(right, vR);

  /* --- integrate --- */
  const prevX = v.pos.x, prevZ = v.pos.z, prevY = v.pos.y;
  v.pos.addScaledVector(v.vel, dt);
  v.vy -= G * dt;
  v.pos.y += v.vy * dt;

  /* --- ground / ramps / air --- */
  // a stage 27.3 hill is solid ground with nothing under it: anything that finds itself below it (put down at
  // street level by a spawn, a respawn or a jump through it) comes up onto it rather than meeting it as a wall
  if (!v.racing) { const tH = terrainAt(v.pos.x, v.pos.z); if (v.pos.y < tH - 0.25) { v.pos.y = tH; v.lastGH = tH; v.vy = Math.max(0, v.vy); } }
  let gH = v.motorFloor ? v.motorFloor(v) : v.racing ? raceGround(v) : groundHeightAt(v.pos.x, v.pos.z, v.pos.y);
  if (gH - v.pos.y > 1.1) {      // tall side/back of a ramp acts as a wall
    v.pos.x = prevX; v.pos.z = prevZ;
    v.vel.multiplyScalar(-0.25);
    gH = groundHeightAt(v.pos.x, v.pos.z, v.pos.y);
  } else if (!v.racing) gH = rampEdge(v, gH, prevX, prevZ, prevY, dt);
  // Respect decks, garage floors and real jumps above the water.
  const surface = float ? waterAt(v.pos.x, v.pos.z)?.y : undefined;
  const skimming = surface != null && surface >= gH && v.pos.y < surface + .15;
  if (surface != null) gH = Math.max(gH, surface);
  const wasAir = v.airborne;
  const vyBefore = v.vy;
  if (v.pos.y <= gH + 0.02) {
    v.pos.y = gH;
    v.vy = Math.abs(gH - v.lastGH) > 1 ? 0 : (gH - v.lastGH) / dt;   // terrain-follow -> launch off lips (a jump of over 1 m in a step is a car put down, not a lip)
    if (v.racing) v.vy = wasAir ? Math.min(0, v.vy) : Math.min(v.vy, 1.5 + Math.hypot(v.vel.x, v.vel.z) * 0.28);   // only real ramps launch you; steps and landings never do
    else if (wasAir) v.vy = Math.min(v.vy, Math.max(0, vyBefore));   // a landing never launches you (onto a ramp's side from the air it threw you up at up to 60 m/s)
    if (!v.racing) {   // a climb is never faster than the steepest ground could lift you at your speed (a push out of a wall or a teleport is no launch)
      const hs = Math.hypot(v.vel.x, v.vel.z), hill = Math.abs(gH - terrainAt(v.pos.x, v.pos.z)) < 1e-3;
      v.vy = Math.min(v.vy, 1.5 + hs * (hill ? CLIMB_HILL : CLIMB_RAMP));
    }
    if (v.vy < -3) v.vy = -3;
    v.airborne = false;
    if (wasAir && !skimming && vyBefore < -6) {
      for (let i = 0; i < 10; i++)
        spawnP(v.pos.x + rr(-1, 1), v.pos.y + 0.3, v.pos.z + rr(-1, 1),
          rr(-3, 3), rr(1, 3), rr(-3, 3), rr(0.6, 1.1), 0.7, 0xb9a184);
      if (vyBefore < -11) damageVehicle(v, (-vyBefore - 11) * 2, v.pos.x, v.pos.z);   // hard landing
      if (v.isBike && vyBefore < -12) v.bail = true;
    }
  } else if (v.pos.y > gH + 0.15) v.airborne = true;
  v.lastGH = gH;
  if (skimming) wheelWake(v, dt);
  else vehicleWater(v, dt);   // stage 28: deep water slows it, brakes a fall and floods the engine (water.js)

  /* --- boundary + colliders (circles along the body and at its corners: bodyCircles) --- */
  if (v.racing) raceBarrier(v);
  else {
  edgeBarrier(v);   // the red and grey barrier at the map edge (beyond the outer road's lanes)
  const R = v.halfW + 0.2, off = Math.max(0, v.halfL - R);
  // QA walls (Dec 14): each circle meets walls along the path it moved this frame, so a fast car or a slow frame
  // can't skip past a thin wall or come out its far side (a jump of 12 m+ is a respawn or a teleport: no path)
  const moved = Math.hypot(v.pos.x - prevX, v.pos.z - prevZ), swept = moved < 12;
  const circles = bodyCircles(v, R, off);
  const beforeX = v.pos.x, beforeZ = v.pos.z;
  for (const [lat, o, r] of circles) {
    const ox = fwd.x * o + right.x * lat, oz = fwd.z * o + right.z * lat;
    _cp.set(v.pos.x + ox, 0, v.pos.z + oz);
    for (const c of nearColliders(_cp.x, _cp.z, r + 1 + (swept ? moved : 0))) {
      if (c.y0 && (v.pos.y + 1.6 < c.y0 || v.pos.y > c.h - 0.15)) continue;   // a rail on another garage level
      // Probe the same swept path as a wall, without applying its bounce, damage or bike ejection.
      if (c.hydrant != null) {
        if (v.pos.y > c.h || v.pos.y + 1.6 < c.h - .8) continue;
        hydrantProbe.copy(_cp);
        if (swept) sweepPush(hydrantProbe, null, c, r, 0, prevX + ox, prevZ + oz);
        else circlePush(hydrantProbe, null, c, r, 0);
        if (!hydrantProbe.equals(_cp) && v.vel.lengthSq() > .01 && breakHydrant(c.hydrant) && online()) {
          for (const id of net.peers.keys()) netDirect(id, { k: "hydrant", i: c.hydrant });
        }
        continue;
      }
      const hitV = swept ? sweepPush(_cp, v.vel, c, r, 0.35, prevX + ox, prevZ + oz) : circlePush(_cp, v.vel, c, r, 0.35);
      if (hitV > 0) {
        v.vel.multiplyScalar(0.86);
        damageVehicle(v, crashDmg(hitV) * (v.kind === "police" ? 0.5 : 0.9), _cp.x - _cnx * r, _cp.z - _cnz * r);
        if (v.isBike && hitV > 7) v.bail = true;
        if (hitV > 7)
          for (let i = 0; i < 6; i++)
            spawnP(_cp.x, 0.6, _cp.z, rr(-4, 4), rr(1, 3), rr(-4, 4), rr(0.4, 0.7), 0.5, 0x9aa0aa);
      }
    }
    v.pos.x = _cp.x - ox;
    v.pos.z = _cp.z - oz;
  }
  // In a corner, resolving the rear of the car can push the nose back
  // into the first wall. Recheck only displaced bodies, without applying
  // a second impulse, crash damage, or another round of debris.
  if (Math.abs(v.pos.x-beforeX)+Math.abs(v.pos.z-beforeZ) > .001) {
    for (let pass=0; pass<3; pass++) {
      const x=v.pos.x, z=v.pos.z;
      for (const [lat,o,r] of circles) {
        const ox=fwd.x*o+right.x*lat, oz=fwd.z*o+right.z*lat;
        _cp.set(v.pos.x+ox,0,v.pos.z+oz);
        for (const c of nearColliders(_cp.x,_cp.z,r+.3)) {
          if (c.hydrant != null || (c.y0 && (v.pos.y+1.6<c.y0 || v.pos.y>c.h-.15))) continue;
          circlePush(_cp,null,c,r,0);
        }
        v.pos.x=_cp.x-ox; v.pos.z=_cp.z-oz;
      }
      if (Math.abs(x-v.pos.x)+Math.abs(z-v.pos.z)<.001) break;
    }
  }
  }

  /* --- drift FX --- */
  const slip = Math.abs(vR);
  const vlen = v.vel.length();
  const drifting = !skimming && !v.airborne && slip > 3.4 && vlen > 6;
  const wx = v.halfW - 0.1, wz = -(v.halfL - 0.75);
  if (drifting) {
    v.skidAcc += vlen * dt;
    v.smokeAcc += dt;
    if (v.skidAcc > 0.55) {
      v.skidAcc = 0;
      const markYaw = Math.atan2(v.vel.x, v.vel.z);
      for (const sx of [-wx, wx]) {
        tmpV.copy(right).multiplyScalar(sx).addScaledVector(fwd, wz).add(v.pos);
        dropSkid(tmpV.x, v.pos.y, tmpV.z, markYaw);
      }
    }
    if (v.smokeAcc > 0.065) {
      v.smokeAcc = 0;
      tmpV.copy(right).multiplyScalar(Math.random() < 0.5 ? -wx : wx).addScaledVector(fwd, wz).add(v.pos);
      spawnP(tmpV.x, v.pos.y + 0.25, tmpV.z,
        v.vel.x * 0.25 + rr(-1, 1), rr(0.6, 1.4), v.vel.z * 0.25 + rr(-1, 1),
        rr(0.4, 0.7) * Math.min(slip / 8, 1.3), rr(0.6, 0.9), 0xd8d9de, v === car ? 0.75 : 1);
    }
  }
  if (v.boosting) {   // nitro flames out the back
    tmpV.copy(fwd).multiplyScalar(-(v.halfL + 0.15)).add(v.pos);
    for (const sx of v.isBike ? [0] : [-0.35, 0.35])
      spawnP(tmpV.x + right.x * sx, v.pos.y + (v.isBike ? 0.45 : 0.35), tmpV.z + right.z * sx,
        -fwd.x * 6 + v.vel.x * 0.6, rr(0, 0.4), -fwd.z * 6 + v.vel.z * 0.6,
        rr(0.18, 0.32), 0.18, Math.random() < 0.5 ? 0x4aa8ff : 0xc8ecff);
  }
  if (inp && inp.f && eff > 0 && speed < 11 && !v.airborne) {   // exhaust puffs
    v.exhaustAcc += dt;
    if (v.exhaustAcc > 0.13) {
      v.exhaustAcc = 0;
      tmpV.copy(fwd).multiplyScalar(-(v.halfL + 0.05)).add(v.pos);
      spawnP(tmpV.x + rr(-0.2, 0.2), v.pos.y + 0.35, tmpV.z,
        -fwd.x * 1.5, 0.6, -fwd.z * 1.5, rr(0.2, 0.35), 0.55, 0x777c88);
    }
  }

  /* --- presentation: body roll/pitch, wheels, brake lights --- */
  v.group.position.copy(v.pos);
  if (v.racing || v.motorFloor) v.group.rotation.y = v.heading; else groundTilt(v, dt, v.airborne || skimming);   // pitch and roll with the ground (ground-tilt.js)
  if (v.racing) racePose(v, dt);
  if (v.raceSkinOn) raceSkinTick(v, dt, vF, steerAngle);
  let rollT, pitchT = THREE.MathUtils.clamp(-aF * 0.012, -0.06, 0.075);
  if (v.isBike) {
    // bikes lean into the turn by lateral g; feet down when stopped; wheelie on a hard launch
    if (!inp) rollT = v.fallen ? 1.45 : 0.17;
    else rollT = speed < 1 ? 0 : THREE.MathUtils.clamp(-(omega * vF) * 0.075, -0.8, 0.8);
    if (v.fallen && !inp) v.vel.multiplyScalar(Math.exp(-3 * dt));
    const want = inp && inp.f && vF > 0.5 && vF < 11 && aF > 5 ? 0.42 : 0;
    v.wheelie = (v.wheelie || 0) + (want - (v.wheelie || 0)) * Math.min(1, (want > (v.wheelie || 0) ? 2.5 : 4) * dt);
    pitchT = -v.wheelie;
  } else if (v.racing) rollT = THREE.MathUtils.clamp(-vR * 0.028 - v.steer * speed * 0.0022, -0.11, 0.11) * (sp.mass > 1.2 ? 1.3 : 1);
  if (v.racing || v.isBike) {
    v.roll += (rollT - v.roll) * Math.min(1, 8 * dt);
    v.pitch += (pitchT - v.pitch) * Math.min(1, 8 * dt);
  } else {
    // stage 13.3: the body sits on springs. It leans out of a turn by the real sideways g, dips its nose under
    // braking and squats under power, bobs over bumps and kerbs and soaks up landings, then settles with a little
    // overshoot. Visual only: the wheels and the collision shape don't move. Tall and heavy vehicles lean more.
    const tall = sp.mass > 1.2 ? 1.4 : 1;
    pitchT *= 0.6;   // a subtle nose dip and squat (about 2.5° at most)
    rollT = THREE.MathUtils.clamp(-(omega * vF) * 0.0042 * tall - vR * 0.02, -0.09, 0.09);
    const dts = Math.min(dt, 1 / 30);
    const rV = v.rollV || 0, pV = v.pitchV || 0;
    v.rollV = rV + ((rollT - (v.roll || 0)) * 120 - rV * 15) * dts;
    v.pitchV = pV + ((pitchT - (v.pitch || 0)) * 110 - pV * 14) * dts;
    v.roll = THREE.MathUtils.clamp((v.roll || 0) + v.rollV * dts, -0.12, 0.12);
    v.pitch = THREE.MathUtils.clamp((v.pitch || 0) + v.pitchV * dts, -0.09, 0.1);
    // heave: kick on landing and from the ground rising or dropping under the car, spring back to ride height
    if (!v.airborne) {
      if (wasAir && vyBefore < -2) v.susV = (v.susV || 0) - Math.min(2.2, -vyBefore * 0.16);
      const dg = (gH - (v.susGH ?? gH)) / Math.max(dts, 1e-3);
      if (Math.abs(dg) > 0.4) v.susV = (v.susV || 0) - THREE.MathUtils.clamp(dg * 0.12, -1.2, 1.2);
    }
    v.susGH = gH;
    v.susV = (v.susV || 0) + ((0 - (v.susY || 0)) * 140 - (v.susV || 0) * 12) * dts;
    v.susY = THREE.MathUtils.clamp((v.susY || 0) + v.susV * dts, -0.12, 0.06);
    v.body.position.y = v.susY;
  }
  v.body.rotation.z = v.roll;
  v.body.rotation.x = v.pitch;
  if (v.isBike) v.body.position.y = Math.max(0, -v.pitch) * 0.68;   // wheelie pivots on the rear axle
  v.wheelSpin += (vF / v.wr) * dt;
  for (const w of v.wheels) {
    w.t.rotation.x = v.wheelSpin;
    w.h.rotation.x = v.wheelSpin;
    if (w.front) w.g.rotation.y = steerAngle * 1.4;
  }
  v.tailMat.emissiveIntensity = v.wreck ? 0 : (inp && (inp.b || inp.hb)) || (!inp && vlen > 0.5) ? 3.2 : 0.8;
  return drifting;
}

export function init() {
  /* ---------------- physics + presentation loop ---------------- */
  fwd = new THREE.Vector3();
  right = new THREE.Vector3();
  tmpV = new THREE.Vector3();
  tmpV2 = new THREE.Vector3();
  _cp = new THREE.Vector3();
  G = 22;
  playerInp = { f: false, b: false, hb: false, steer: 0 };
}

/* The map-edge barrier for cars and bikes. It sits where it is drawn (02-city-build.js,
   inner face at HALF - 0.95), so the whole outer road stays drivable. The body's real
   extent along each axis is used, and only the speed INTO the barrier bounces back:
   speed along it is trimmed once per hit, so scraping along the edge never stops a car
   (the old clamp at WALL sat on the outer lane and cut 20% of the speed every frame). */
export const EDGE_IN = 0.95;
export function edgeBarrier(v) {
  if (NEWMAP) { coastBarrier(v); return; }
  const face = HALF - EDGE_IN;
  const ax = Math.abs(fwd.x) * v.halfL + Math.abs(fwd.z) * v.halfW;   // body half-size along x
  const az = Math.abs(fwd.z) * v.halfL + Math.abs(fwd.x) * v.halfW;   // ... along z
  const lx = face - ax, lz = face - az;
  const was = v._edge > 0;   // touched the barrier in the last few frames: still the same scrape
  if (v._edge > 0) v._edge--;
  if (Math.abs(v.pos.x) > lx) v.vel.z *= edgeHit(v, "x", lx, was);
  if (Math.abs(v.pos.z) > lz) v.vel.x *= edgeHit(v, "z", lz, was);
}
// new map: the edge is the outer ocean boundary (world-edge.js; stage 27 had it at the coast): the body stops there, the
// speed into it bounces back weakly and the speed along it is trimmed once per hit, as at the old barrier
function coastBarrier(v) {
  const h = coastPush(v.pos.x, v.pos.z, Math.max(v.halfW, v.halfL) * 0.85);
  const was = v._edge > 0;
  if (v._edge > 0) v._edge--;
  if (!h) return;
  v.pos.x += h.nx * h.pen; v.pos.z += h.nz * h.pen;
  const out = -(v.vel.x * h.nx + v.vel.z * h.nz);   // speed toward the water
  v._edge = 8;
  if (out <= 0) return;
  v.vel.x += h.nx * out * 1.3; v.vel.z += h.nz * out * 1.3;
  const k = was ? 1 - Math.min(0.02, out * 0.002) : 1 - Math.min(0.3, out * 0.03);
  v.vel.x *= k; v.vel.z *= k;
}
// keep the body at the barrier; bounce the speed going into it; return the factor for the speed along it:
// a real knock on first touch, then only a light rub while the car keeps leaning on the barrier
function edgeHit(v, k, lim, was) {
  const s = Math.sign(v.pos[k]), out = v.vel[k] * s;
  v.pos[k] = s * lim;
  v._edge = 8;
  if (out <= 0) return 1;
  v.vel[k] = -s * out * 0.3;
  // a glancing hit turns the nose along the barrier, like a real car sliding down a wall
  const f = (k === "x" ? fwd.x : fwd.z) * s, into = Math.asin(Math.min(1, f));
  if (into > 0 && into < 0.8) {
    const par = k === "x" ? (fwd.z >= 0 ? 0 : Math.PI) : (fwd.x >= 0 ? Math.PI / 2 : -Math.PI / 2);
    let d = par - v.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
    v.heading += d * (was ? 0.12 : 0.35);
  }
  return was ? 1 - Math.min(0.02, out * 0.002) : 1 - Math.min(0.3, out * 0.03);
}

// Dec 14, 2026 ("on the ramp, sometimes if you hit the edge with a car, the car jumps to the sky straight"): the
// car follows the ground by setting its climb speed to (ground rise) / dt, which on a slope is the ramp's launch.
// Driving into the side of a stunt ramp or the edge of a raised deck, the ground under it jumps up to a metre in
// one step, and that became a climb of up to 60 m/s: straight into the sky. Now a rise steeper than any ramp
// (EDGE_SLOPE over the last 25 cm) is an edge: up to MOUNT (the old 1.1 m wall limit) the car still gets up onto it
// as before, but with a small hop (and, above KERB, a jolt that costs some speed) instead of a launch; anything
// higher is a wall the car slides along (or bounces off, head on). Stage 27.3 hills (terrain) keep their own
// handling. Gate: check:rampedge.
export const EDGE_SLOPE = 0.55, KERB = 0.3, MOUNT = 1.1, KERB_VY = 2.2, CLIMB_RAMP = 0.34, CLIMB_HILL = 1.1;
function rampEdge(v, gH, px, pz, py, dt) {
  const base = Math.max(py, v.lastGH);   // where the wheels were (on the ground, or above it in the air)
  const rise = gH - base;
  if (rise <= 0.02 || gH - v.pos.y < -0.02) return gH;   // not climbing, or still above it (landing on top)
  if (Math.abs(gH - terrainAt(v.pos.x, v.pos.z)) < 1e-3) return gH;   // a hill, not an edge
  const d = Math.hypot(v.pos.x - px, v.pos.z - pz);
  // a slope or a step? judge it over the last 25 cm only, so a fast car covering half a metre a frame still meets a
  // kerb as a kerb, not as a slope it climbs at full speed (the steepest stunt ramp is 0.28, garage ramps 0.3)
  let from = base, L = d;
  if (d > 0.25) { L = 0.25; from = groundHeightAt(v.pos.x - ((v.pos.x - px) / d) * L, v.pos.z - ((v.pos.z - pz) / d) * L, py); }
  if (gH - from <= L * EDGE_SLOPE + 0.02) return gH;   // a slope
  if (rise <= MOUNT) {   // a kerb or a low platform: up onto it with a small hop and a jolt, not a launch
    v.pos.y = gH; v.lastGH = gH - Math.min(rise, KERB_VY * dt); v.vy = Math.min(v.vy, KERB_VY);
    if (rise > KERB) { const k = 1 - Math.min(0.3, (rise - KERB) * 0.4); v.vel.x *= k; v.vel.z *= k; }
    return gH;
  }
  // a wall: keep the move along whichever axis stays clear (slide along the edge), lose the push into it
  const ok = (x, z) => { const g = groundHeightAt(x, z, py); return g - base <= Math.hypot(x - px, z - pz) * EDGE_SLOPE + 0.02 || g - base <= MOUNT; };
  const okX = ok(v.pos.x, pz), okZ = ok(px, v.pos.z);
  if (okX && (!okZ || Math.abs(v.vel.x) >= Math.abs(v.vel.z))) { v.pos.z = pz; v.vel.z *= -0.2; v.vel.x *= 0.85; }
  else if (okZ) { v.pos.x = px; v.vel.x *= -0.2; v.vel.z *= 0.85; }
  else { v.pos.x = px; v.pos.z = pz; v.vel.multiplyScalar(-0.25); }
  return groundHeightAt(v.pos.x, v.pos.z, v.pos.y);
}
