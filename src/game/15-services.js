// ambulance + fire truck AI
// (38.5: the side jobs, src/game/missions/side-jobs.js, reuse reachable(), hoseSpray() and serviceInput(): the vigilante
// job's suspect drives the road grid the way an ambulance does)
import * as THREE from "three";
import { N, _wc, roadPos } from "./01-city-layout.js";
import { NET } from "./road-net.js";
import { NEWMAP } from "./map-mode.js";
import { roadY, wetStep } from "./road-surface.js";
import { buildEmergency, car, disposeVehicle, vehicles } from "./04-vehicles.js";
import { spawnP, vLocalToWorld } from "./05-player.js";
import { focusPos, inView, rr2, traffic } from "./07-traffic.js";
import { pdArm, pdLeg, pdPelvis, pdTorso, peds, rejoinWalk, turnToward } from "./08-peds.js";
import { simNow } from "./10-damage-explosions.js";
import { hasLOS } from "./11-wanted.js";
import { planNext } from "./12-police.js";
import { flash } from "./14-law-loop.js";

// state owned by this file
export let svc, _sin, _fp;

// Match incidents to their actual surface, including bridge decks. (38.5: the side jobs pick their scenes with it too)
export function reachable(p) {
  return !NEWMAP || (!wetStep(p.x, p.z) && Math.abs(roadY(p.x, p.z) - p.y) < 1.6);
}
function dryLine(a, b) {
  if (!NEWMAP) return true;
  const dx = b.x - a.x, dz = b.z - a.z;
  const n = Math.ceil(Math.hypot(dx, dz) / 1.5);
  for (let i = 1; i <= n; i++) if (wetStep(a.x + dx * i / n, a.z + dz * i / n)) return false;
  return true;
}

export function spawnService(role, targetPos) {
  if (!reachable(targetPos)) return null;
  for (let tries = 0; tries < 30; tries++) {
    const n = NET.nodes[Math.floor(Math.random() * NET.nodes.length)];   // any junction (road-net.js: curves too)
    const x = n.x, z = n.z;
    const d = Math.hypot(x - focusPos.x, z - focusPos.z);
    if (d < 90 || d > 175 || (tries < 22 && inView(x, z, 220))) continue;
    if (NEWMAP && wetStep(x, z)) continue;
    if (vehicles.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < 12)) continue;
    const v = buildEmergency(role);
    v.pos.set(x, NEWMAP ? roadY(x, z) : 0, z); v.lastGH = v.pos.y;
    v.heading = Math.atan2(targetPos.x - x, targetPos.z - z);
    v.group.position.copy(v.pos);
    v.group.rotation.y = v.heading;
    v.ai = { active: true, role, phase: "go", target: targetPos.clone(), wp: null, prev: null, cur: null,
      stuckT: 0, revT: 0, revSteer: 1, age: 0, bank: v.pos.clone(), scan: 0, worker: null, subject: null, phase0: Math.random() * 6 };
    return v;
  }
  return null;
}
// drive the road grid to a point, then go direct for the last stretch and stop
export function serviceInput(v, dt) {
  const ai = v.ai;
  _sin.f = false; _sin.b = false; _sin.hb = false; _sin.steer = 0;
  if (ai.phase === "work") { v.vel.set(0, 0, 0); _sin.hb = true; return _sin; }
  // Look ahead along actual momentum, including when backing up.
  if (NEWMAP && wetStep(v.pos.x + v.vel.x * .3, v.pos.z + v.vel.z * .3)) {
    v.vel.set(0, 0, 0); ai.revT = ai.revT > 0 ? 0 : 1; ai.wp = ai.route = null;
    _sin.hb = true; return _sin;
  }
  if (ai.revT > 0) { ai.revT -= dt; _sin.b = true; _sin.steer = -ai.revSteer; return _sin; }
  const tgt = ai.target;
  const dist = Math.hypot(tgt.x - v.pos.x, tgt.z - v.pos.z);
  let tx, tz;
  ai.scan -= dt;
  if (ai.scan <= 0) {
    ai.scan = .25;
    ai.direct = dist < 21 && hasLOS(v.pos, tgt) && dryLine(v.pos, tgt);
  }
  if (ai.direct) { tx = tgt.x; tz = tgt.z; }
  else {
    if (!ai.wp || Math.hypot(ai.wp.x - v.pos.x, ai.wp.z - v.pos.z) < 5 + v.halfL * 0.8) planNext(v, tgt, 8 + v.halfL * 0.8);
    tx = ai.wp.x; tz = ai.wp.z;
  }
  let e = Math.atan2(tx - v.pos.x, tz - v.pos.z) - v.heading;
  while (e > Math.PI) e -= Math.PI * 2;
  while (e < -Math.PI) e += Math.PI * 2;
  const vF = v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading);
  if (Math.abs(vF) < 0.8 && dist > 12) ai.stuckT += dt; else ai.stuckT = Math.max(0, ai.stuckT - dt * 2);
  if (ai.stuckT > 1.8) { ai.revT = 1.3; ai.revSteer = Math.sign(e) || 1; ai.stuckT = 0; ai.wp = null; }
  _sin.steer = THREE.MathUtils.clamp(e * 2.2, -1, 1);
  let tgtSpd = ai.phase === "go" ? 21 : 13;
  tgtSpd *= 1 - Math.min(0.8, Math.abs(e) / (v.halfL > 3 ? 1.1 : 1.6));
  const stopAt = ai.role === "fire" ? 13 : 9;
  if (ai.phase === "go") tgtSpd = Math.min(tgtSpd, Math.max(ai.direct ? 0 : 5, dist - stopAt) * 0.9);
  _sin.f = vF < tgtSpd;
  _sin.b = vF > tgtSpd + 2.5;
  return _sin;
}
export function crewPed(v, look) {
  let best = null, bd = -1;
  for (const p of peds) {
    if (p.seat > 0 || p.cop || p.worker || p.emsBy || p.mg || p.state === "fight" || p.state === "down" || p.state === "getup") continue;
    const d = p.pos.distanceToSquared(focusPos);
    if (d > bd) { bd = d; best = p; }
  }
  if (!best) return null;
  const exit = new THREE.Vector3();
  const d = v.doors.find((door) => {
    vLocalToWorld(v, door.side * (v.halfW + 0.9), door.hingeZ - 0.45, exit);
    exit.y = NEWMAP ? roadY(exit.x, exit.z) : 0;
    return Math.abs(exit.y - v.pos.y) < 1.6 && dryLine(v.pos, exit) && dryLine(exit, v.ai.target) && hasLOS(exit, v.ai.target);
  });
  if (!d) return null;
  best.pos.copy(exit); best.vel.set(0, 0, 0); best.cross = null;
  best.state = "work"; best.worker = v; best.tilt = 0; best.lift = 0; best.workT = 0;
  d.target = 1;
  setTimeout(() => { d.target = 0; }, 1500);
  const col = (m, i, hex) => m.setColorAt(i, _wc.setHex(hex));
  col(pdTorso, best.idx, look[0]); col(pdPelvis, best.idx, look[1]);
  col(pdArm, best.idx * 2, look[0]); col(pdArm, best.idx * 2 + 1, look[0]);
  col(pdLeg, best.idx * 2, look[1]); col(pdLeg, best.idx * 2 + 1, look[1]);
  for (const m of [pdTorso, pdPelvis, pdArm, pdLeg]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  return best;
}
// where's the fire? (live position of a burning vehicle / traffic wreck)
export function firePos(s, out) {
  if (!s) return null;
  if (s.traffic) {
    const t = s.ref;
    if (t.mode === "off" || !(t.burnT > 0 && (!t.wreck || t.burnT < 45))) return null;
    return out.copy(t.pos);
  }
  const v = s.ref;
  if (vehicles.indexOf(v) < 0 || !((v.health <= 0 && !v.wreck) || (v.wreck && v.burnT < 45))) return null;
  return out.copy(v.pos);
}
export function extinguish(s) {
  if (s.traffic) {
    const t = s.ref;
    if (t.wreck) t.burnT = 60; else { t.burnT = 0; t.dmg = 70; }
  } else {
    const v = s.ref;
    if (v.wreck) v.burnT = 60; else { v.health = 8; v.burnT = 0; }
  }
}
export function updateWorker(p, dt) {
  const v = p.worker;
  if (!v || vehicles.indexOf(v) < 0 || !v.ai?.active || v.wreck || v.ai.worker !== p) {
    p.worker = null; p.seat = 0; rejoinWalk(p); return 0;
  }
  const ai = v.ai;
  let tgt = null, reach = 0.9;
  if (ai.role === "ems") {
    const s = ai.subject;
    if (s && s.ko && s.state === "down") tgt = s.pos;
  } else { tgt = firePos(ai.subject, _fp); reach = 5.5; }
  if (!tgt || !reachable(tgt) || p.pos.distanceToSquared(tgt) > 25 * 25) { finishJob(v, p); return 0; }
  const dx = tgt.x - p.pos.x, dz = tgt.z - p.pos.z, d = Math.hypot(dx, dz);
  turnToward(p, dx, dz, 8, dt);
  if (d > reach) {
    p.pos.x += (dx / d) * Math.min(3.2 * dt, d - reach + 0.01);
    p.pos.z += (dz / d) * Math.min(3.2 * dt, d - reach + 0.01);
    p.seat = 0;
    return 3.2;
  }
  if (Math.abs(p.pos.y - tgt.y) > 1.6 || !dryLine(p.pos, tgt) || !hasLOS(p.pos, tgt)) {
    finishJob(v, p); return 0;
  }
  p.workT += dt;
  if (ai.role === "ems") {
    p.seat = Math.min(0.55, p.seat + dt * 2);     // kneel
    if (p.workT > 3.5) {
      const s = ai.subject;
      s.ko = false; s.revived = true; s.timer = 0;
      finishJob(v, p);
    }
  } else {
    hoseSpray(p.pos, dx, dz, d);   // a stream of spray arcing onto the flames
    if (p.workT > 4) { extinguish(ai.subject); flash("FIRE OUT", "#9fd8ff", 1.4); finishJob(v, p); }
  }
  return 0;
}
// a hose's spray from `from` ({ x, y, z }: the nozzle's feet) towards a fire dx, dz away (d = their length): one drop a
// call (38.5: the firefighter side job's truck sprays with it too, src/game/missions/side-jobs.js)
export function hoseSpray(from, dx, dz, d) {
  const k = Math.random(), r = d || 1;
  spawnP(from.x + (dx / r) * 0.6, from.y + 1.2, from.z + (dz / r) * 0.6,
    (dx / r) * 8 + rr2(-0.6, 0.6), 2 + rr2(-0.5, 0.5), (dz / r) * 8 + rr2(-0.6, 0.6),
    rr2(0.12, 0.25), 0.7, k < 0.5 ? 0xd8ecff : 0xffffff);
}
export function finishJob(v, p) {
  if (p?.worker === v) {
    p.worker = null; p.seat = 0;
    if (p.state === "work") rejoinWalk(p);
  }
  if (!v.ai) return;
  v.ai.worker = null;
  v.ai.phase = "leave";
  v.siren = false;
  v.ai.wp = v.ai.route = null;
  v.ai.age = v.ai.scan = v.ai.revT = v.ai.stuckT = 0;
  if (v.ai.subject?.emsBy === v) v.ai.subject.emsBy = null;
  v.ai.subject = null;
  // head for a far corner of the map
  if (NEWMAP) {   // new map: the far end of the island's road network
    let far = NET.nodes[0], fd = -1;
    for (let k = 0; k < 12; k++) { const n = NET.nodes[Math.floor(Math.random() * NET.nodes.length)]; const d = Math.hypot(n.x - v.pos.x, n.z - v.pos.z); if (d > fd) { fd = d; far = n; } }
    v.ai.target.set(far.x, 0, far.z);
    return;
  }
  v.ai.target.set(roadPos[Math.random() < 0.5 ? 0 : N], 0, roadPos[Math.floor(Math.random() * (N + 1))]);
}
export function updateServices(dt) {
  svc.t -= dt;
  const svcVeh = svc.units;
  svcVeh.length = 0;
  for (const v of vehicles) if ((v.kind === "ems" || v.kind === "fire") && v.ai) svcVeh.push(v);
  if (svc.t <= 0) {
    svc.t = 2;
    // A stolen or externally despawned unit must not keep a patient reserved.
    for (const p of peds) if (p.emsBy && (!svcVeh.includes(p.emsBy) || !p.emsBy.ai.active || p.emsBy.ai.subject !== p)) p.emsBy = null;
    // At most one incident per role. Reuse the slot once the unit leaves the scene.
    function busy(role) {
      let leaving = 0;
      for (const v of svcVeh) {
        if (v.ai.role !== role || !v.ai.active || v.wreck) continue;
        if (v.ai.phase !== "leave" || v.ai.age < 12 || ++leaving >= 2) return true;
      }
      return false;
    }
    // ambulance for anyone knocked out nearby
    if (!busy("ems")) {
      const p = peds.find((q) => q.ko && q.state === "down" && !q.emsBy && !q.mg && q.pos.distanceTo(focusPos) < 160 && reachable(q.pos));
      if (p) { const v = spawnService("ems", p.pos); if (v) { v.ai.subject = p; p.emsBy = v; } }
    }
    // fire truck for anything burning
    if (!busy("fire")) {
      let s = null;
      for (const v of vehicles)
        if (((v.health <= 0 && !v.wreck) || (v.wreck && v.burnT < 30)) && v.pos.distanceTo(focusPos) < 160 && reachable(v.pos)) { s = { ref: v }; break; }
      if (!s) for (const t of traffic)
        if (t.mode !== "off" && t.burnT > 0 && (!t.wreck || t.burnT < 30) && t.pos.distanceTo(focusPos) < 160 && reachable(t.pos)) { s = { ref: t, traffic: true }; break; }
      if (s) { const v = spawnService("fire", firePos(s, _fp) || focusPos); if (v) v.ai.subject = s; }
    }
  }
  for (const v of svcVeh) {
    const ai = v.ai;
    ai.age += dt;
    if (v.wreck) ai.active = false;
    if (ai.phase !== "leave" && (!ai.active || v === car || ai.age > (ai.phase === "work" ? 18 : 55))) finishJob(v, ai.worker);
    if (NEWMAP && ai.active && v !== car) {
      if (reachable(v.pos)) ai.bank.copy(v.pos);
      else {
        v.pos.copy(ai.bank); v.lastGH = v.pos.y; v.vy = 0; v.vel.set(0, 0, 0);
        ai.wp = ai.route = null;
      }
    }
    const d = Math.hypot(v.pos.x - focusPos.x, v.pos.z - focusPos.z);
    if (v !== car && (d > 280 || (ai.phase === "leave" || v.wreck || !ai.active) && (d > 80 || ai.active && ai.age > 35 && d > 25) && !inView(v.pos.x, v.pos.z, 220))) {
      if (ai.phase !== "leave") finishJob(v, ai.worker);
      disposeVehicle(v);
      continue;
    }
    if (!ai.active) continue;
    // follow a moving subject
    if (ai.phase === "go") {
      if (ai.role === "ems") {
        const s = ai.subject;
        if (!s || !s.ko || s.state !== "down") { finishJob(v, null); continue; }
        ai.target.copy(s.pos);
      } else if (!firePos(ai.subject, ai.target)) { finishJob(v, null); continue; }
      if (!reachable(ai.target)) { finishJob(v, null); continue; }
      const dd = Math.hypot(ai.target.x - v.pos.x, ai.target.z - v.pos.z);
      if (dd < (ai.role === "fire" ? 16 : 12) && v.vel.length() < 1.2 && dryLine(v.pos, ai.target) && hasLOS(v.pos, ai.target)) {
        ai.age = 0; v.vel.set(0, 0, 0);
        ai.phase = "work";
        ai.worker = crewPed(v, ai.role === "ems" ? [0xf2f2f2, 0x2a4a8a] : [0x2a2a30, 0x8a6a1a]);
        if (!ai.worker) finishJob(v, null);
      }
    } else if (ai.phase === "work" && (!ai.worker || ai.worker.worker !== v || ai.worker.state !== "work")) finishJob(v, ai.worker);
    // sirens on the way there, lights flicker while working
    const ph = Math.sin(simNow * 12 + ai.phase0) > 0;
    const on = ai.phase !== "leave";
    v.lbR.color.setHex(v.lbCols[0]).multiplyScalar(on && ph ? 3.2 : 0.35);
    v.lbB.color.setHex(v.lbCols[1]).multiplyScalar(on && !ph ? 3.2 : 0.35);
    v.siren = ai.phase === "go";
  }
}

export function init() {
  /* =====================================================================
     EMERGENCY SERVICES — knocked-out people get an ambulance + paramedic,
     burning wrecks get a fire truck + firefighter with a hose.
     ===================================================================== */
  svc = { t: 0, units: [] };
  _sin = { f: false, b: false, hb: false, steer: 0 };
  // a crew member at work: paramedic kneels by the patient, firefighter hoses the fire
  _fp = new THREE.Vector3();
}
