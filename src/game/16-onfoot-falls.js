// knockdowns, jump out of moving cars, helicopter bail, parachute, fall damage, bike bail-offs
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { WALL, circlePush, nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { HELIPADS, attachHeadlights, car, ownCar, set_car } from "./04-vehicles.js";
import { player, pushFromVehicles, session, spawnP, vLocalToWorld, vehicleTopAt } from "./05-player.js";
import { camState, keys } from "./06-skids-input.js";
import { rr2 } from "./07-traffic.js";
import { camShake, repairVehicle, set_camShake } from "./10-damage-explosions.js";
import { flash, overlayT } from "./14-law-loop.js";
import { pl, playerHurt } from "./18-combat-core.js";

// state owned by this file
export let myChute, chuteFold;

/* ---------------- player knockdown + bike bail-offs ---------------- */
export function knockPlayer(vx, vz, spd, dur = 2.4, hurt) {
  if (session.mode !== "foot" || player.down > 0 || overlayT > 0) return;
  playerHurt(hurt != null ? hurt : Math.max(0, spd - 3) * 2.2, player.pos.x - vx, player.pos.z - vz);
  player.down = dur;
  player.dvel.set(vx * 0.6, 2 + spd * 0.1, vz * 0.6);
  player.heading = Math.atan2(-vx, -vz);
  for (let i = 0; i < 4; i++)
    spawnP(player.pos.x + rr2(-0.4, 0.4), 0.15, player.pos.z + rr2(-0.4, 0.4), rr2(-1.2, 1.2), rr2(0.2, 0.8), rr2(-1.2, 1.2), rr2(0.12, 0.24), 0.5, 0xb9a184);
}
// a helicopter that got wrecked or abandoned far away comes back to its pad
export function updateHelipads(dt) {
  for (const pad of HELIPADS) {
    const v = pad.v;
    if (v === car && session.mode !== "foot") continue;
    const away = Math.hypot(v.pos.x - pad.x, v.pos.z - pad.z) > 25;
    const youFar = Math.hypot(player.pos.x - v.pos.x, player.pos.z - v.pos.z) > 90 && Math.hypot(player.pos.x - pad.x, player.pos.z - pad.z) > 70;
    if ((v.wreck && v.burnT > 20) || (away && youFar && !v.airborne)) heliToPad(v);
  }
}
export function heliToPad(v) {
  const pad = HELIPADS.find((o) => o.v === v);
  if (!pad) return;
  repairVehicle(v);
  v.pos.set(pad.x, 0, pad.z); v.vel.set(0, 0, 0); v.vy = 0; v.heading = pad.h; v.spool = 0; v.airborne = false;
  v.pitch = 0; v.roll = 0; v.body.rotation.set(0, 0, 0);
  v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
  if (car === v && session.mode === "foot") { set_car(ownCar); attachHeadlights(ownCar); }
}
export function heliBail() {
  const v = car;
  scene.attach(player.rig.g);
  player.attached = false; player.seat = 0; player.lean = 0; player.reach = 0;
  player.seq = { phase: "idle", t: 0 };
  session.mode = "foot";
  vLocalToWorld(v, v.doors[0].side * (v.halfW + 0.9), v.doors[0].hingeZ - 0.4, player.pos);
  player.pos.y = v.pos.y + 0.6;
  player.heading = v.heading; player.tilt = 0; player.vel.set(0, 0, 0);
  player.air = { vx: v.vel.x * 0.8, vz: v.vel.z * 0.8, vy: Math.min(v.vy, 0) + 1.5, chute: false, t: 0, hbPrev: true, openT: 0 };
  v.doors[0].target = 0;
  flash("SPACE — OPEN PARACHUTE", "#9fe8ff", 2.4);
}
// parachute canopy (shared look for you and friends)
export function makeChute(col) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.65, side: THREE.DoubleSide });
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), m);
  canopy.scale.set(3.4, 1.15, 2.4); canopy.position.y = 3.6; canopy.castShadow = true;
  g.add(canopy);
  const stripe = new THREE.Mesh(new THREE.SphereGeometry(1.01, 18, 8, -0.35, 0.7, 0, Math.PI / 2.6),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, side: THREE.DoubleSide }));
  stripe.scale.copy(canopy.scale); stripe.position.copy(canopy.position);
  g.add(stripe);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0x222226 });
  for (const [x, z] of [[-2.9, -0.9], [2.9, -0.9], [-2.9, 0.9], [2.9, 0.9]]) {
    const a = new THREE.Vector3(x, 3.55, z), b = new THREE.Vector3(Math.sign(x) * 0.2, 1.55, 0);
    const L = a.distanceTo(b);
    const ln = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, L, 4), lineMat);
    ln.position.copy(a).add(b).multiplyScalar(0.5);
    ln.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.clone().sub(b).normalize());
    g.add(ln);
  }
  g.visible = false;
  scene.add(g);
  return g;
}
export function updateAir(dt) {
  const a = player.air;
  a.t += dt;
  const cyaw = Math.atan2(player.pos.x - camState.pos.x, player.pos.z - camState.pos.z);
  const ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), iz = (keys.f ? 1 : 0) - (keys.b ? 1 : 0);
  let dx = 0, dz = 0;
  if (ix || iz) {
    const c = Math.cos(cyaw), sn = Math.sin(cyaw);
    dx = sn * iz - c * ix; dz = c * iz + sn * ix;
    const L = Math.hypot(dx, dz); dx /= L; dz /= L;
    let dh = Math.atan2(dx, dz) - player.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    player.heading += dh * Math.min(1, (a.chute ? 2.5 : 4) * dt);
  }
  const above = player.pos.y - landHeightAt(player.pos.x, player.pos.z, player.pos.y);
  // SPACE pulls the cord (it also opens by itself if you leave it late)
  if (a.jump && above > 25) { a.noChute = false; a.jump = false; }
  if (!a.chute && !a.noChute && ((keys.hb && !a.hbPrev) || (above < 28 && a.t > 0.8 && a.vy < -10))) {
    a.chute = true; a.openT = 0; myChute.visible = true; chuteFold = 0;
  } else if (a.chute && a.openT > 0.4 && keys.hb && !a.hbPrev) {   // cut away: no second canopy, gravity takes over
    a.chute = false; a.noChute = true; a.cut = true; myChute.visible = false; chuteFold = 0;
    flash("PARACHUTE CUT", "#ffb08a", 1.2);
  }
  a.hbPrev = keys.hb;
  if (a.chute) {
    a.openT += dt;
    a.vy += (-4.2 - a.vy) * Math.min(1, 2.8 * dt);
    const fx = Math.sin(player.heading) * 3.5, fz = Math.cos(player.heading) * 3.5;   // the canopy glides forward
    a.vx += (dx * 6 + fx - a.vx) * Math.min(1, 1.4 * dt);
    a.vz += (dz * 6 + fz - a.vz) * Math.min(1, 1.4 * dt);
  } else if (a.jump) {
    a.vy = Math.max(-50, a.vy - 13 * dt);
    if (dx || dz) { a.vx += (dx * 5.5 - a.vx) * Math.min(1, 1.2 * dt); a.vz += (dz * 5.5 - a.vz) * Math.min(1, 1.2 * dt); }
  } else {
    a.vy = Math.max(-50, a.vy - 9.8 * dt);
    a.vx += (dx * 10 - a.vx) * Math.min(1, 0.7 * dt);
    a.vz += (dz * 10 - a.vz) * Math.min(1, 0.7 * dt);
  }
  player.pos.x += a.vx * dt; player.pos.z += a.vz * dt; player.pos.y += a.vy * dt;
  for (const c of nearColliders(player.pos.x, player.pos.z, 1)) if (c.h > player.pos.y + 0.3) circlePush(player.pos, null, c, 0.35, 0);
  if (a.jump) pushFromVehicles(player);
  player.pos.x = THREE.MathUtils.clamp(player.pos.x, -WALL, WALL);
  player.pos.z = THREE.MathUtils.clamp(player.pos.z, -WALL, WALL);
  player.vel.set(a.vx, 0, a.vz);
  player.animSpeed = 0;
  player.tilt += ((a.chute || a.t < 0.35 || a.jump ? 0 : 1.05) - player.tilt) * Math.min(1, 4 * dt);   // belly-down in freefall
  const g = Math.max(landHeightAt(player.pos.x, player.pos.z, player.pos.y), a.vy <= 0 ? vehicleTopAt(player.pos.x, player.pos.z, player.pos.y) : -1e9);
  if (player.pos.y <= g) {
    const impact = -a.vy;
    player.pos.y = g; player.air = null; player.tilt = 0;
    if (a.chute) chuteFold = 0.001;
    if (impact > 11) knockPlayer(a.vx, a.vz, impact * 1.05, 2.2, Math.pow(impact - 10, 1.3) * 1.9);   // the higher the drop the harder you land: ~80 m+ is fatal
  }
}
export function poseAir(ch) {
  const r = ch.rig, a = player.air;
  const setA = (arm, fore, x, z, e) => { arm.rotation.set(x, 0, z); fore.rotation.set(e, 0, 0); };
  if (a.jump) {   // a hop: knees up, arms out for balance
    setA(r.armL, r.foreL, -0.9, -0.35, -0.6); setA(r.armR, r.foreR, -0.9, 0.35, -0.6);
    r.legL.rotation.x = -0.75; r.legR.rotation.x = 0.35;
  } else if (a.chute) {   // hands up on the toggles, legs hanging
    setA(r.armL, r.foreL, -2.6, -0.35, -0.7); setA(r.armR, r.foreR, -2.6, 0.35, -0.7);
    r.legL.rotation.x = 0.12; r.legR.rotation.x = -0.05;
  } else {        // spread out, belly to the ground
    setA(r.armL, r.foreL, -0.35, -1.3, -0.5); setA(r.armR, r.foreR, -0.35, 1.3, -0.5);
    r.legL.rotation.x = 0.3; r.legR.rotation.x = 0.3;
  }
}
export function updateChute(dt) {
  if (player.air && player.air.chute) {
    const k = Math.min(1, player.air.openT / 0.5);
    myChute.scale.set(0.2 + 0.8 * k, 0.4 + 0.6 * k, 0.2 + 0.8 * k);
    myChute.position.copy(player.pos);
    myChute.rotation.set(0, player.heading, 0);
  } else if (chuteFold > 0) {   // collapses after you land
    chuteFold += dt;
    myChute.position.y -= dt * 1.6;
    myChute.scale.y = Math.max(0.05, 1 - chuteFold);
    if (chuteFold > 1.4) { chuteFold = 0; myChute.visible = false; }
  } else myChute.visible = false;
}
export function jumpOut() {
  const v = car, sp = v.vel.length();
  scene.attach(player.rig.g);
  player.attached = false; player.seat = 0; player.lean = 0; player.reach = 0;
  player.seq = { phase: "idle", t: 0 };
  session.mode = "foot";
  const d = v.doors && v.doors[0], side = d ? d.side : -1;
  vLocalToWorld(v, side * (v.halfW + (v.isBike ? 0.4 : 0.5)), d ? d.hingeZ - 0.45 : 0, player.pos);
  player.pos.y = v.pos.y + 0.35;
  if (d) d.target = 1;   // the door swings open as you go
  if (v.isBike) v.fallen = true;
  // you leave with the car's momentum plus a push away from the door, then tumble along the road
  const c = Math.cos(v.heading), s = Math.sin(v.heading), ox = c * side, oz = -s * side;
  const vx = v.vel.x * 0.9 + ox * 2.6, vz = v.vel.z * 0.9 + oz * 2.6;
  playerHurt(Math.max(0, sp - 7) * 1.25, player.pos.x - vx, player.pos.z - vz);
  player.down = 1.5 + Math.min(1.6, sp * 0.045);
  player.dvel.set(vx, 2.2 + sp * 0.05, vz);
  player.heading = Math.atan2(vx, vz);
  player.tilt = 0; player.vel.set(0, 0, 0); pl.onObj = null;
  for (let i = 0; i < 6; i++)
    spawnP(player.pos.x + rr2(-0.4, 0.4), 0.15, player.pos.z + rr2(-0.4, 0.4), vx * 0.2 + rr2(-1, 1), rr2(0.2, 0.9), vz * 0.2 + rr2(-1, 1), rr2(0.14, 0.26), 0.6, 0xb9a184);
  set_camShake(Math.max(camShake, 0.25));
}
export function bailOff(v) {
  if (session.mode !== "drive" || car !== v) return;
  scene.attach(player.rig.g);
  player.attached = false;
  player.seat = 0; player.lean = 0; player.reach = 0;
  player.seq = { phase: "idle", t: 0 };
  session.mode = "foot";
  player.pos.copy(player.rig.g.position);
  player.pos.y = Math.max(player.pos.y, 0.3);
  v.fallen = true;
  knockPlayer(v.vel.x * 1.2, v.vel.z * 1.2, v.vel.length());
  v.vel.multiplyScalar(0.6);
  flash("BAILED!", "#ffb08a", 1.2);
}

export function init() {
  myChute = makeChute(0xff4fd8);
  chuteFold = 0;
}
