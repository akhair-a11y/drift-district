// dents, smoke/fire, traffic damage + wreck tint, rockets, fireball/smoke FX, explodeAt
import { WATER_Y } from "./water.js";
import * as THREE from "three";
import { BIKE_PUSH_MASS, riderThrow } from "./bike-fall.js";
import { camera, isGuest, remoteVehs, scene, sun } from "./00-scene.js";
import { _wc } from "./01-city-layout.js";
import { reshade } from "./car-detail.js";
import { lightDir } from "./03-time-weather.js";
import { car, glassMat, shapeGlassMat, vehicles } from "./04-vehicles.js";
import { player, session, spawnP } from "./05-player.js";
import { camState } from "./06-skids-input.js";
import { SEE_THRU, focusPos, rr2, tBody, tCab, tRoof, tUp, toFree, traffic } from "./07-traffic.js";
import { knockPed, peds } from "./08-peds.js";
import { shapeColor } from "./09-carjack.js";
import { crime } from "./11-wanted.js";
import { damagePoliceHeli, heliNear, helis } from "./13-police-heli-hq.js";
import { wasted } from "./14-law-loop.js";
import { knockPlayer } from "./16-onfoot-falls.js";
import { _rh, hitPed, playerHurt, rayHit } from "./18-combat-core.js";
import { netDirect, netEvent } from "./23-online.js";
import { sfxBoom, sfxCrash, sfxRocket } from "./37-audio.js";
import { afterBoom, updateChain } from "./chain-boom.js";
import { updateNetRockets } from "./net-rockets.js";
import { resetDamageLook, updateDamageLook, warmDamageLook } from "./damage-look.js";
import { crashGlass, restoreGlass, shatterAll, warmGlass } from "./glass-break.js";
import { parkHooks } from "./parking-spots.js";
import { pedAlarm } from "./ped-life.js";

// state owned by this file
export let WRECK_COL, camShake, simNow, crashDmg, massRatio, _sx, _sy, _sc;
export let _up, rockets, rocketG, rocketM, rocketTip, rocketFire, rocketFlameG, rocketLights;
export let boomLight, boomT, rocketWarm, warmFrames, _rkD, _rkT, aimObj, fxTex;
export let FIRE_N, SMOKE_N, fires, smokes, fireHead, smokeHead, FIRE_A, FIRE_B;
export let FIRE_C;
// setters for other files
export function set_camShake(v) { return (camShake = v); }
export function set_simNow(v) { return (simNow = v); }
export function set_warmFrames(v) { return (warmFrames = v); }
export function set_aimObj(v) { return (aimObj = v); }

export function dentVehicle(v, lx, lz, amount) {
  const depth = Math.min(0.3, amount * 0.0055);
  if (depth < 0.01) return;
  for (const dm of v.dents) {
    if (!dm.mesh.visible) continue;              // a hidden body (the Ayan GT's other model) isn't dented
    const pos = dm.geo.attributes.position, o = dm.orig;
    const cx = lx - dm.mesh.position.x, cz = lz - dm.mesh.position.z;
    const cl = Math.hypot(cx, cz) || 1;
    const ix = -cx / cl, iz = -cz / cl;          // crumple inward, away from the hit
    let touched = false;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const d = Math.hypot(x - cx, z - cz);
      if (d > 1.25) continue;
      const w = 1 - d / 1.25, push = depth * w * w;
      let nx = x + ix * push, ny = y - (y > 0 ? push * 0.35 : 0), nz = z + iz * push;
      const ox = o[i * 3], oy = o[i * 3 + 1], oz = o[i * 3 + 2];
      const dx = nx - ox, dy = ny - oy, dz = nz - oz, dl = Math.hypot(dx, dy, dz);
      if (dl > 0.45) { const k = 0.45 / dl; nx = ox + dx * k; ny = oy + dy * k; nz = oz + dz * k; }
      pos.setXYZ(i, nx, ny, nz);
      touched = true;
    }
    if (touched) { pos.needsUpdate = true; reshade(dm.geo); }
  }
}
export function damageVehicle(v, amount, wx, wz, byPlayer) {
  if (v.racing) return;
  if (byPlayer) v.blameT = simNow;
  if (v.remote) {
    if (v.netId && v.peerId && amount > 0.3) netDirect(v.peerId, { k: "copcar", n: v.netId, d: Math.round(amount * 10) / 10 });
    else if (v.peerCar && amount > 0.3) netDirect(v.peerId, { k: "carhit", d: Math.round(amount * 10) / 10 });   // a friend's own car
    if (amount >= 300 && v.netId && v.peerId) netDirect(v.peerId, { k: "copcar", n: v.netId, d: 400 });
    return;
  }
  if (v.armor) amount *= v.armor;   // stage 25: a tank shrugs off most of it (tank.js)
  if (amount <= 0.5 || v.wreck) return;
  sfxCrash(wx, v.pos.y + 0.6, wz, amount);
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  const dx = wx - v.pos.x, dz = wz - v.pos.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  v.health = Math.max(0, v.health - amount);
  dentVehicle(v, lx, lz, amount);
  crashGlass(v, amount, wx, wz);   // stage 15.5: a hard crash or a blast breaks the windows nearest it
  if (amount > 12) {   // stage 15.1: sparks off the metal where a hard hit lands
    const n = Math.min(10, Math.round(amount / 4)), y = v.pos.y + v.bodyY + 0.2;
    for (let i = 0; i < n; i++)
      spawnP(wx + rr2(-0.2, 0.2), y + rr2(-0.15, 0.2), wz + rr2(-0.2, 0.2), rr2(-4, 4) + v.vel.x * 0.4, rr2(1.5, 4.5), rr2(-4, 4) + v.vel.z * 0.4,
        rr2(0.05, 0.1), rr2(0.18, 0.4), 0xffc23a);
  }
  if (lz > v.halfL * 0.45 && amount > 9) {    // front hit smashes a headlamp
    const lamp = v.lamps.find((m) => m.visible && Math.sign(m.position.x) === Math.sign(lx || 1)) ||
      v.lamps.find((m) => m.visible);
    if (lamp) lamp.visible = false;
  }
  if (v.health < 35 && v.doors.length > 1) v.doors[v.doors.length - 1].loose = true;
  v.paint.color.copy(v.baseCol).multiplyScalar(0.45 + (0.55 * v.health) / 100);
  if (v === car && session.mode === "drive") camShake = Math.max(camShake, Math.min(0.6, amount / 60));
}
export function repairVehicle(v, newCol) {
  for (const dm of v.dents) {
    dm.geo.attributes.position.array.set(dm.orig);
    dm.geo.attributes.position.needsUpdate = true;
    reshade(dm.geo);
  }
  v.lamps.forEach((m) => { m.visible = true; });
  v.doors.forEach((d) => { d.loose = false; d.target = 0; });
  if (newCol !== undefined) { v.col = newCol; v.baseCol.setHex(newCol); }
  v.paint.color.copy(v.baseCol);
  v.health = 100; v.wreck = false; v.burnT = 0;
  v.tailMat.emissiveIntensity = 0.8;
  resetDamageLook(v);   // stage 15.1: shine and clean glass back
  restoreGlass(v);      // stage 15.5: broken windows back
}
// smoke from the bonnet, then flames, then a burnt-out shell that smoulders
export function vehicleFx(v, dt) {
  const stage = updateDamageLook(v);   // stage 15.1: scratches, cracked glass, lamps out, burnt shell (damage-look.js)
  if (v.wreck) v.burnT += dt;
  else if (v.health <= 0) {
    v.burnT += dt;
    if (v.burnT > 15) { explodeVehicle(v); return; }   // 15 s to bail out once it's burning
  }
  if (v.isBoat && v.wreck && v.pos.y < WATER_Y - 0.4) return;
  if (v.health > 40 && !v.wreck) return;
  if (v.wreck && v.burnT > 60) return;
  v.fxT -= dt;
  if (v.fxT > 0) return;
  const fire = (!v.wreck && v.health <= 0) || (v.wreck && v.burnT < 45);
  const flicker = !fire && stage === 4 && !v.armor;   // critical: small flames lick out under the bonnet before it really burns
  v.fxT = fire ? 0.06 : v.health < 20 ? 0.11 : 0.2;
  const mine = v === car && session.mode === "drive";   // keep your own windscreen clear
  const s = Math.sin(v.heading), c = Math.cos(v.heading);
  const hz = v.wreck ? 0 : v.halfL - 0.6, hy = v.pos.y + v.bodyY + 0.35;
  const x = v.pos.x + s * hz, z = v.pos.z + c * hz;
  if (fire)
    spawnP(x + rr2(-0.4, 0.4), hy, z + rr2(-0.4, 0.4), rr2(-0.4, 0.4), rr2(1.5, 3), rr2(-0.4, 0.4),
      rr2(0.25, 0.5), 0.45, Math.random() < 0.5 ? 0xff7a1a : 0xffc23a);
  else if (flicker && Math.random() < 0.6)
    spawnP(x + rr2(-0.3, 0.3), hy - 0.05, z + rr2(-0.3, 0.3), rr2(-0.2, 0.2), rr2(0.8, 1.6), rr2(-0.2, 0.2),
      rr2(0.12, 0.26), 0.3, Math.random() < 0.5 ? 0xff7a1a : 0xffc23a);
  spawnP(x, hy + 0.2, z, v.vel.x * 0.3 + rr2(-0.3, 0.3), rr2(1.2, 2.2), v.vel.z * 0.3 + rr2(-0.3, 0.3),
    rr2(0.28, 0.5) * (mine ? 0.75 : 1), rr2(0.9, 1.4), v.health < 20 || v.wreck ? 0x2a2a2e : 0x9a9ca4, mine ? 0.5 : 1);
}
export function placeSun(focusP) {
  const R = sun.shadow.camera.right;
  _sc.set(camState.look.x - camState.pos.x, 0, camState.look.z - camState.pos.z);
  if (_sc.lengthSq() > 1e-4) _sc.normalize().multiplyScalar(R * 0.45);
  _sc.add(focusP); _sc.y = focusP.y;
  _sx.crossVectors(_up, lightDir); if (_sx.lengthSq() < 1e-6) _sx.set(1, 0, 0); _sx.normalize();
  _sy.crossVectors(lightDir, _sx).normalize();
  const texel = (2 * R) / sun.shadow.mapSize.x;
  const u = Math.round(_sc.dot(_sx) / texel) * texel, v = Math.round(_sc.dot(_sy) / texel) * texel, w = _sc.dot(lightDir);
  _sc.copy(_sx).multiplyScalar(u).addScaledVector(_sy, v).addScaledVector(lightDir, w);
  sun.target.position.copy(_sc);
  sun.position.copy(_sc).addScaledVector(lightDir, 200);
}
// a bullet through the windscreen kills the driver (the car rolls to a stop); one into a bike rider knocks them off
export function trafficOccupantHit(t, pt, dir, byPlayer) {
  const ty = t.type, b = ty.body, u = ty.up;
  if (ty.box) return;
  const c = Math.cos(t.heading), sn = Math.sin(t.heading), dx = pt.x - t.pos.x, dz = pt.z - t.pos.z;
  const lz = dx * sn + dz * c;
  if (ty.bike) {
    if (t.riderGone || pt.y < b[3] + 0.3) return;
    if (isGuest()) { netEvent("tk", { i: t.idx }); t.riderGone = true; return; }
    killRider(t, dir);
  } else {
    if (t.driverDead || pt.y < b[3] + b[1] / 2 + 0.02 || Math.abs(lz - u[4]) > u[2] / 2 + 0.15) return;
    if (isGuest()) { netEvent("tk", { i: t.idx }); t.driverDead = true; return; }
    t.driverDead = true; toFree(t);
  }
  for (let i = 0; i < 8; i++) spawnP(pt.x, pt.y, pt.z, dir.x * 2 + rr2(-1, 1), rr2(0.3, 1.5), dir.z * 2 + rr2(-1, 1), rr2(0.07, 0.14), 0.45, 0x8a1010);
  if (byPlayer) crime("hitped");
}
// the rider comes off: a pedestrian body thrown from the bike, which falls over
export function dumpBody(t) {   // the dead driver ends up on the road by the door
  let p = null, far = 0;
  for (const q of peds) { if (q.seat || q.cop || q.worker || q.state === "fight") continue; const d = q.pos.distanceTo(focusPos); if (d > far) { far = d; p = q; } }
  if (!p) return;
  const c = Math.cos(t.heading), sn = Math.sin(t.heading), sx = (t.type.body[0] / 2 + 0.7);
  p.pos.set(t.pos.x + c * sx, 0.4, t.pos.z - sn * sx); p.heading = t.heading;
  knockPed(p, c * 1.5, -sn * 1.5, 2);
  p.hp = 0; p.ko = true; p.koT = 0;
}
export function killRider(t, dir, kill = true, push = null) {   // kill false: knocked off in a crash, they get back up; push: a car's shove, they go with it
  t.riderGone = true; toFree(t);
  // the bike keeps nearly all its speed (it falls over and scrapes to a stop, bike-fall.js) and starts to slew round
  t.vel.x *= 0.95; t.vel.z *= 0.95;
  t.ang += rr2(-1, 1) * Math.min(1.5, t.speed / 10);
  let p = null, far = 0;
  for (const q of peds) { if (q.seat || q.cop || q.worker || q.state === "fight") continue; const d = q.pos.distanceTo(focusPos); if (d > far) { far = d; p = q; } }
  if (!p) return;
  p.pos.set(t.pos.x, 1.1, t.pos.z); p.heading = t.heading;
  const th = riderThrow(t.heading, t.speed, dir);   // off the bike at about its speed, low over the road
  if (push) { th.vx += push.x * 0.85; th.vz += push.z * 0.85; }   // hit by a car: carried along with the shove
  knockPed(p, th.vx, th.vz, th.spd);
  if (kill) { p.hp = 0; p.ko = true; p.koT = 0; }
}
export function tintTraffic(t) {   // damage darkens the paint; a wreck is burnt black all over
  const w = t.wreck, k = Math.max(0.4, 1 - (t.dmg || 0) / 230);
  const c = w ? WRECK_COL : _wc.setHex(t.col).multiplyScalar(k);
  shapeColor(t, c);
  tBody.setColorAt(t.idx, c); tCab.setColorAt(t.idx, c);
  if (SEE_THRU[t.type.name]) tRoof.setColorAt(t.idx, c);
  if (t.type.upPaint) tUp.setColorAt(t.idx, c);
  for (const m of [tBody, tCab, tRoof, tUp]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
}
export function damageTraffic(t, amt) {
  if (t.wreck || amt <= 0.5) return;
  if (isGuest()) {   // the host owns traffic; a rocket still blackens it here straight away
    netEvent("td", { i: t.idx, a: Math.round(amt * 10) / 10 });
    if (amt >= 250) { t.wreck = true; t.predT = performance.now() / 1000; t.dmg = 400; tintTraffic(t); }
    return;
  }
  t.dmg = (t.dmg || 0) + amt;
  if (amt >= 250) { t.wreck = true; t.burnT = 0.001; tintTraffic(t); toFree(t); return; }   // a rocket: burnt out on the spot
  tintTraffic(t);
  if (t.dmg >= 150 && !t.burnT) t.burnT = amt >= 250 ? 8.01 : 0.001;   // a rocket: it goes up straight away
}
export function trafficFx(t, dt) {
  if (!t.dmg || t.dmg < 95) return;
  if (t.burnT > 0 && !t.wreck) {
    t.burnT += dt;
    if (t.burnT > 8) {
      t.wreck = true; t.burnT = 0.001;
      tintTraffic(t);
      toFree(t);
      explodeAt(t.pos.x, t.pos.z, 1, null);
      return;
    }
  } else if (t.wreck) t.burnT += dt;
  if (t.wreck && t.burnT > 60) return;
  t.fxT = (t.fxT || 0) - dt;
  if (t.fxT > 0) return;
  const fire = (t.burnT > 0 && !t.wreck) || (t.wreck && t.burnT < 45);
  t.fxT = fire ? 0.07 : 0.2;
  const s = Math.sin(t.heading), c = Math.cos(t.heading), hz = t.wreck ? 0 : t.type.body[2] / 2 - 0.6;
  const x = t.pos.x + s * hz, z = t.pos.z + c * hz, y = t.type.body[3] + 0.4;
  if (fire) spawnP(x, y, z, rr2(-0.4, 0.4), rr2(1.5, 3), rr2(-0.4, 0.4), rr2(0.25, 0.5), 0.45,
    Math.random() < 0.5 ? 0xff7a1a : 0xffc23a);
  spawnP(x, y + 0.2, z, rr2(-0.3, 0.3), rr2(1.2, 2.2), rr2(-0.3, 0.3), rr2(0.28, 0.5), rr2(0.9, 1.4),
    t.dmg > 125 || t.wreck ? 0x2a2a2e : 0x9a9ca4);
}
   // every gun model drawn once at load, so pulling one out never stutters
export function fireRocket(o, d, skip, tgt, speed, turn) {
  sfxRocket(o);
  const m = new THREE.Group();
  m.add(new THREE.Mesh(rocketG, rocketM));
  const tipM = new THREE.Mesh(rocketTip, rocketM); tipM.position.z = 0.65; m.add(tipM);
  const f = new THREE.Mesh(rocketFlameG, rocketFire); f.position.z = -0.6; f.scale.set(1, 1, 2.2); m.add(f);
  m.position.copy(o); m.lookAt(o.x + d.x, o.y + d.y, o.z + d.z);
  scene.add(m);
  const light = rocketLights.find((L) => !L.userData.busy) || null;
  if (light) { light.userData.busy = true; light.intensity = 2.5; light.position.copy(o); }
  rockets.push({ m, pos: o.clone(), vel: d.clone().multiplyScalar(speed || 62), life: 5, skip, tgt, turn: turn || 4, light });
}
// anything solid within a metre or so of the rocket sets it off (moving cars included)
export function rocketNear(r) {
  const P = r.pos;
  for (const t of traffic) {
    if (t.mode === "off") continue;
    const dx = P.x - t.pos.x, dz = P.z - t.pos.z;
    if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
    const c = Math.cos(t.heading), sn = Math.sin(t.heading), lx = dx * c - dz * sn, lz = dx * sn + dz * c;
    const b = t.type.body, top = Math.max(b[3] + b[1] / 2, t.type.up[3] + t.type.up[1] / 2);
    if (Math.abs(lx) < b[0] / 2 + 0.7 && Math.abs(lz) < b[2] / 2 + 0.7 && P.y < top + 0.7) { _rh.kind = "traffic"; _rh.obj = t; return true; }
  }
  { const ph = heliNear(P.x, P.y, P.z, 3.2); if (ph) { _rh.kind = "pheli"; _rh.obj = ph; return true; } }
  for (const v of remoteVehs.length ? vehicles.concat(remoteVehs) : vehicles) {
    if (v === r.skip || v.wreck || !v.group.visible) continue;
    const dx = P.x - v.pos.x, dz = P.z - v.pos.z;
    if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
    const c = Math.cos(v.heading), sn = Math.sin(v.heading), lx = dx * c - dz * sn, lz = dx * sn + dz * c;
    if (Math.abs(lx) < v.halfW + 0.7 && Math.abs(lz) < v.halfL + 0.7 && P.y > v.pos.y - 0.5 && P.y < v.pos.y + v.bodyY + (v.isHeli ? 2.3 : 1.7)) { _rh.kind = "veh"; _rh.obj = v; return true; }
  }
  return false;
}
export function updateRockets(dt) {
  boomT = Math.max(0, boomT - dt); boomLight.intensity = boomT * 22;
  updateBoomFx(dt);
  updateChain(dt);   // chain reactions waiting to go off (chain-boom.js)
  updateNetRockets(dt);   // friends' rockets in the air (net-rockets.js)
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    r.life -= dt;
    if (r.tgt) {   // homing: turn toward the target, go off right next to it
      const tp = r.tgt();
      if (!tp) r.tgt = null;
      else {
        const sp = r.vel.length();
        _rkD.subVectors(tp, r.pos);
        const dd = _rkD.length();
        if (dd < 2.2) { r.life = 0; r.pos.copy(tp); }
        else { _rkD.multiplyScalar(sp / dd); r.vel.lerp(_rkD, Math.min(1, dt * r.turn * (dd < 25 ? 2.2 : 1))).setLength(sp); }
      }
    }
    const step = r.vel.length() * dt;
    _rkD.copy(r.vel).normalize();
    let h = rayHit(r.pos, _rkD, step + 0.3, "player", r.skip);
    let boom = r.life <= 0 || r.pos.y < 0.15;
    if (h.kind) { r.pos.copy(h.point); boom = true; }
    else { r.pos.addScaledVector(r.vel, dt); if (rocketNear(r)) { h = _rh; boom = true; } }
    if (r.light) r.light.position.copy(r.pos);
    if (!r.tgt) r.vel.y -= 1.2 * dt;
    r.m.position.copy(r.pos); r.m.lookAt(r.pos.x + r.vel.x, r.pos.y + r.vel.y, r.pos.z + r.vel.z);
    for (let q = 0; q < 2; q++)
      spawnP(r.pos.x - _rkD.x * (0.7 + q * step * 0.5), r.pos.y - _rkD.y * (0.7 + q * step * 0.5), r.pos.z - _rkD.z * (0.7 + q * step * 0.5), rr2(-0.5, 0.5), rr2(0.3, 1), rr2(-0.5, 0.5), rr2(0.35, 0.7), 1.4, q === 0 && Math.random() < 0.5 ? 0xffb060 : 0xc8c8cc, 1);
    if (boom) {
      scene.remove(r.m); rockets.splice(i, 1);
      if (r.light) { r.light.intensity = 0; r.light.userData.busy = false; }

      if (h.kind === "veh" && h.obj) blowUp(h.obj);
      if (h.kind === "pheli" && h.obj) damagePoliceHeli(h.obj, 9999, true);
      if (h.kind === "traffic" && h.obj) damageTraffic(h.obj, 400);
      if (h.kind === "ped" && h.obj) hitPed(h.obj, 300, _rkD.x, _rkD.z, true);
      explodeAt(r.pos.x, r.pos.z, 1.1, null, true, r.pos.y);
    }
  }
}
// a rocket (or a blast right next to it) destroys a car on the spot
const TANK_HIT = 110;   // (tank.js TANK.hitDmg; with the armour, about a third of a tank's health)
export function blowUp(v) {
  if (v.racing || v.wreck) return;
  if (v.armor) { damageVehicle(v, TANK_HIT, v.pos.x, v.pos.z, true); return; }   // a tank takes a third of its health per direct hit
  if (v.remote) { damageVehicle(v, 400, v.pos.x, v.pos.z, true); return; }   // a friend's car: their game blows it up
  v.blameT = simNow; v.health = 0;
  explodeVehicle(v);
}
export function boomFx(x, y, z, power) {
  const nF = Math.round(16 * power), nS = Math.round(12 * power);
  for (let k = 0; k < nF; k++) {
    const f = fires[fireHead++ % FIRE_N], a = Math.random() * 6.28, r = Math.random() * 1.6 * power;
    f.sp.position.set(x + Math.cos(a) * r, y + Math.random() * 1.2, z + Math.sin(a) * r);
    f.vel.set(Math.cos(a) * rr2(1, 5) * power, rr2(2, 7) * power, Math.sin(a) * rr2(1, 5) * power);
    f.t = 0; f.life = rr2(0.55, 1.05); f.s0 = rr2(1, 2) * power; f.s1 = rr2(3.5, 6.5) * power; f.delay = k < 5 ? 0 : Math.random() * 0.18;
    f.sp.visible = true; f.sp.material.opacity = 0; f.sp.scale.setScalar(0.01);
  }
  for (let k = 0; k < nS; k++) {
    const m = smokes[smokeHead++ % SMOKE_N], a = Math.random() * 6.28, r = Math.random() * 2 * power;
    m.sp.position.set(x + Math.cos(a) * r, y + 0.5 + Math.random(), z + Math.sin(a) * r);
    m.vel.set(Math.cos(a) * rr2(0.5, 2), rr2(2, 4.5), Math.sin(a) * rr2(0.5, 2));
    m.t = 0; m.life = rr2(2.4, 3.8); m.s0 = rr2(2, 3) * power; m.s1 = rr2(7, 11) * power; m.delay = 0.12 + Math.random() * 0.35;
    m.sp.material.rotation = Math.random() * 6.28; m.rot = rr2(-0.4, 0.4);
    m.sp.visible = true; m.sp.material.opacity = 0; m.sp.scale.setScalar(0.01);
  }
  boomLight.position.set(x, y + 2, z); boomT = 0.6;
}
export function updateBoomFx(dt) {
  for (const f of fires) {
    if (!f.sp.visible) continue;
    if (f.delay > 0) { f.delay -= dt; continue; }
    f.t += dt;
    const u = f.t / f.life;
    if (u >= 1) { f.sp.visible = false; continue; }
    f.sp.position.addScaledVector(f.vel, dt); f.vel.multiplyScalar(Math.exp(-3 * dt)); f.vel.y += 2.5 * dt;
    f.sp.scale.setScalar(f.s0 + (f.s1 - f.s0) * (1 - (1 - u) * (1 - u)));
    const c = f.sp.material.color;
    if (u < 0.3) c.copy(FIRE_A).lerp(FIRE_B, u / 0.3); else c.copy(FIRE_B).lerp(FIRE_C, (u - 0.3) / 0.7);
    f.sp.material.opacity = Math.min(1, u * 12) * Math.pow(1 - u, 1.3);
  }
  for (const m of smokes) {
    if (!m.sp.visible) continue;
    if (m.delay > 0) { m.delay -= dt; continue; }
    m.t += dt;
    const u = m.t / m.life;
    if (u >= 1) { m.sp.visible = false; continue; }
    m.sp.position.addScaledVector(m.vel, dt); m.vel.multiplyScalar(Math.exp(-0.9 * dt)); m.vel.y += 0.4 * dt;
    m.sp.scale.setScalar(m.s0 + (m.s1 - m.s0) * Math.sqrt(u));
    m.sp.material.rotation += m.rot * dt;
    m.sp.material.color.setHex(0x221e1c).lerp(_wc.setHex(0x6e6862), u);
    m.sp.material.opacity = Math.min(1, u * 6) * 0.78 * (1 - u);
  }
}
export function explodeAt(x, z, power, src, byPlayer, y = 0.8) {
  if (parkHooks.wake) parkHooks.wake(x, z, y, 13);   // parked cars in reach become real ones first (24-parked.js)
  sfxBoom(x, y, z, power);
  boomFx(x, Math.max(0.3, y), z, power);
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2, sp = rr2(3, 11) * power;
    spawnP(x, 0.8, z, Math.cos(a) * sp, rr2(3, 10) * power, Math.sin(a) * sp, rr2(0.5, 1.4), rr2(0.5, 1.1),
      i % 3 === 0 ? 0x2a2a2e : i % 3 === 1 ? 0xff7a1a : 0xffd04a);
  }
  const R = 11;
  const cd = Math.hypot(camera.position.x - x, camera.position.z - z);
  camShake = Math.max(camShake, 1.2 * (1 - Math.min(1, cd / 60)));
  for (const p of peds) {
    if (p.seat > 0) continue;
    const dx = p.pos.x - x, dz = p.pos.z - z, d = Math.hypot(dx, dz);
    if (d < R) { const k = (12 * (1 - d / R)) / (d || 1); knockPed(p, dx * k, dz * k, 14); if (byPlayer && d < R * 0.55) { p.hp = 0; p.ko = true; p.koT = 0; if (p.cop) crime("copkill"); } }
  }
  pedAlarm(x, z, 45);   // stage 20.1: people further out run from the blast (ped-life.js)
  for (const t of traffic) {
    if (t.mode === "off") continue;
    const dx = t.pos.x - x, dz = t.pos.z - z, d = Math.hypot(dx, dz);
    if (d < R && d > 0.1) {
      toFree(t);
      const k = (14 * (1 - d / R)) / (t.type.bike ? Math.max(t.type.mass, BIKE_PUSH_MASS) : t.type.mass) / d;   // a bike slides off, it isn't launched
      t.vel.x += dx * k; t.vel.z += dz * k; t.ang += rr2(-2, 2);
      damageTraffic(t, byPlayer && d < 5.5 ? 400 : 60 * (1 - d / R));
    }
  }
  for (const o of vehicles) {
    if (o === src) continue;
    const dx = o.pos.x - x, dz = o.pos.z - z, d = Math.hypot(dx, dz);
    if (d < R && d > 0.1) {
      const k = (12 * (1 - d / R)) / (o.isBike ? Math.max(o.spec.mass, BIKE_PUSH_MASS) : o.spec.mass) / d;
      o.vel.x += dx * k; o.vel.z += dz * k;
      if (byPlayer && d < 5.5 && !o.wreck && o !== car) blowUp(o);
      else damageVehicle(o, 55 * (1 - d / R), x, z, byPlayer || (src && simNow - (src.blameT ?? -99) < 15));
    }
  }
  for (const h of helis) {   // police helicopters caught in the blast (a heli crashing into the street included)
    if (!h.on || h.dead) continue;
    const d = Math.hypot(h.pos.x - x, h.pos.y - y, h.pos.z - z);
    if (d < 9) damagePoliceHeli(h, byPlayer && d < 6 ? 9999 : 260 * (1 - d / 9), byPlayer);
  }
  if (session.mode === "foot") {
    const dx = player.pos.x - x, dz = player.pos.z - z, d = Math.hypot(dx, dz);
    if (d < 10) { playerHurt(130 * (1 - d / 10), x, z); knockPlayer((dx / (d || 1)) * 12, (dz / (d || 1)) * 12, 12); }
  }
  // explodable things nearby go off one after another; friends online get this blast too (chain-boom.js)
  afterBoom(x, y, z, power, src, byPlayer || (src && simNow - (src.blameT ?? -99) < 15));
}
export function explodeVehicle(v) {
  v.wreck = true; v.health = 0; v.burnT = 0;
  v.paint.color.copy(WRECK_COL);
  v.lamps.forEach((m) => { m.visible = false; });
  v.tailMat.emissiveIntensity = 0;
  shatterAll(v);   // stage 15.5: the blast takes every window out
  v.vy = 7; v.airborne = true; v.pos.y += 0.05;
  v.vel.x += rr2(-2, 2); v.vel.z += rr2(-2, 2);
  if (v.ai) v.ai.active = false;
  explodeAt(v.pos.x, v.pos.z, 1, v);
  if (v.kind === "police" && simNow - (v.blameT ?? -99) < 15) crime("copkill");   // only if you did it
  if (v === car && session.mode !== "foot") wasted();
}

export function init() {
  /* =====================================================================
     DAMAGE — body panels crumple where they're hit, lamps smash, doors
     work loose, the engine loses power, then smokes, burns and blows.
     ===================================================================== */
  WRECK_COL = new THREE.Color(0x161616);
  camShake = 0, simNow = 0;
  crashDmg = (s, ratio = 1) => Math.pow(Math.max(0, s - 5), 1.2) * 0.42 * ratio;
 // ~17% for a 110 km/h wall hit
  massRatio = (mOther, mSelf) => 0.4 + 0.6 * THREE.MathUtils.clamp(mOther / mSelf, 0.3, 3);
  // sun shadow box: centred a little ahead of the camera and snapped to whole shadow-map
  // texels, so shadow edges stay still instead of shimmering as you move
  _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _sc = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  rockets = [];
  rocketG = new THREE.CylinderGeometry(0.11, 0.11, 1.0, 10).rotateX(Math.PI / 2), rocketM = new THREE.MeshStandardMaterial({ color: 0x6b6f3a, metalness: 0.4, roughness: 0.5 });
  rocketTip = new THREE.ConeGeometry(0.11, 0.3, 10).rotateX(Math.PI / 2);
  rocketFire = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(4) });
  rocketFlameG = new THREE.SphereGeometry(0.2, 10, 8);
  // lights live in the scene from the start (at zero): adding one mid-game recompiles every shader = a hitch
  rocketLights = [0, 1, 2].map(() => { const L = new THREE.PointLight(0xff9a40, 0, 14, 2); scene.add(L); return L; });
  boomLight = new THREE.PointLight(0xffa050, 0, 40, 2);
 scene.add(boomLight);
  boomT = 0;
  // a hidden copy rides inside the player so its materials are ready before the first shot
  rocketWarm = new THREE.Group();
  rocketWarm.add(new THREE.Mesh(rocketG, rocketM), new THREE.Mesh(rocketFlameG, rocketFire));
  rocketWarm.scale.setScalar(0.001);
  player.rig.hips.add(rocketWarm);
  warmDamageLook(rocketWarm, [glassMat, shapeGlassMat]);   // stage 15.1: cracked and sooty glass compiled before the first crash
  warmGlass(rocketWarm);   // stage 15.5: the falling window shards too
  rocketWarm.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: null, transparent: true, opacity: 0.01, blending: THREE.AdditiveBlending, depthWrite: false })));
  warmFrames = 5;
  _rkD = new THREE.Vector3(), _rkT = new THREE.Vector3();
  aimObj = null;
  /* ---- fireballs + rolling black smoke (pooled sprites, built at load so the first blast never stutters) ---- */
  fxTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.3, "rgba(255,255,255,0.85)"); gr.addColorStop(0.65, "rgba(255,255,255,0.3)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    // lumpy edges so it reads as flame / smoke, not a disc
    for (let k = 0; k < 26; k++) { const a = Math.random() * 6.28, r = 26 + Math.random() * 22, rad = 10 + Math.random() * 16;
      const gg = g.createRadialGradient(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 0, 64 + Math.cos(a) * r, 64 + Math.sin(a) * r, rad);
      gg.addColorStop(0, "rgba(255,255,255,0.35)"); gg.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gg; g.fillRect(0, 0, 128, 128); }
    return new THREE.CanvasTexture(c);
  })();
  FIRE_N = 48, SMOKE_N = 40, fires = [], smokes = [];
  for (let i = 0; i < FIRE_N; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.visible = false; sp.renderOrder = 4; scene.add(sp); fires.push({ sp, t: 0, life: 0, vel: new THREE.Vector3(), s0: 1, s1: 3, delay: 0 });
  }
  for (let i = 0; i < SMOKE_N; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex, color: 0x2a2624, transparent: true, opacity: 0, depthWrite: false }));
    sp.visible = false; sp.renderOrder = 3; scene.add(sp); smokes.push({ sp, t: 0, life: 0, vel: new THREE.Vector3(), s0: 1, s1: 5, delay: 0, rot: 0 });
  }
  fireHead = 0, smokeHead = 0;
  FIRE_A = new THREE.Color(2.0, 1.05, 0.3), FIRE_B = new THREE.Color(1.5, 0.38, 0.06), FIRE_C = new THREE.Color(0.45, 0.08, 0.02);
}
