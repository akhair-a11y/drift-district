import { tryRescue } from "./crew-rescue.js";
// weapons table, player state, tracers/muzzle flash, ray hits, applyHit, auto-target
import { buildGunModel } from "./gun-models.js";
import * as THREE from "three";
import { buildBat } from "./bat-model.js";
import { ui } from "./ctx.js";
import { camera, mount, net, netShots, online, remoteTargets, remoteVehs, scene, skyDome } from "./00-scene.js";
import { nearColliders } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { buildHeli, car, disposeVehicle, vehicles } from "./04-vehicles.js";
import { _c, player, session, spawnP, zeroM } from "./05-player.js";
import { camState, keys } from "./06-skids-input.js";
import { rr2, traffic } from "./07-traffic.js";
import { knockPed, peds, scarePed } from "./08-peds.js";
import { damageTraffic, damageVehicle, set_aimObj, trafficOccupantHit } from "./10-damage-explosions.js";
import { crime, hasLOS, law } from "./11-wanted.js";
import { damagePoliceHeli, rayPoliceHeli } from "./13-police-heli-hq.js";
import { flash, overlayT, wasted } from "./14-law-loop.js";
import { netDirect } from "./23-online.js";
import { riding } from "./25-passengers.js";
import { race, raceLock } from "./26-race-core.js";
import { TO, onTrackPos } from "./27-race-track.js";
import { raceShot, tyreWorld } from "./30-race-tyres.js";
import { sfxShot } from "./37-audio.js";
import { shotHazards } from "./chain-boom.js";
import { STANCE, stanceHead, stanceHit } from "./stance.js";
import { shootGlass } from "./glass-break.js";
import { shootTrafficGlass } from "./traffic-glass.js";
import { NEWMAP } from "./map-mode.js";
import { buildAxeModel } from "./axe.js";
import { fofProvoke, fofShots } from "./npc-fof.js";
import { passiveBlocks } from "./passive-pvp.js";   // 40.2 (HEADS-UP): passive players take and deal no PvP damage
import { WATER_HIT, WATER_Y, splash, waterAt } from "./water.js";
const _pst = { stc: [0, 0], heading: 0 };   // the player's stance, for the hit test

// state owned by this file
export let WEAPONS, WI, pl, mouse, camYaw, hitStop, lastBrawlAtk, combatCam;
export let camPitch, carCamOff, lastMouseLook, mouseLocked, unlockQuiet, wheelVec, mouseLook, adsWas;
export let adsSince, _orb, camDist, lookBack, lookBackWas, mouseSteer, mousePitchIn, lastSteerT;
export let scoped, scopeFov, freeCam, _fcD, curW, god, cheatBuf, godOn;
// missile lock (helicopter missiles and the rocket launcher): window = radius round the crosshair as a share of the
// screen height, time = seconds held inside it before it locks, grace = how long it may slip out without resetting
export const LOCK = { win: 0.05, time: 0.6, grace: 0.15 };
export let buzzed, HELI_W, hw, wheelHeli, START_AMMO, gunMat, woodMat, gunGroup;
export let gunModels, TRACERS, trPos, trGeo, trMat, trLines, trLife, trHead;
export let flashGeo, flashes, flHead, CAS, casMesh, cas, casHead, _cq;
export let _cm, _cs, HOLES, holeTex, holeMesh, holeHead, _hn, _hz;
export let _hp, muzzleLight, muzzleT, _rh, raycaster, _ndc, _aimPt, _o;
let _fy;
export let _d, _scr, _cf, isThreat, canTarget;
// setters for other files
export function set_camYaw(v) { return (camYaw = v); }
export function set_hitStop(v) { return (hitStop = v); }
export function set_lastBrawlAtk(v) { return (lastBrawlAtk = v); }
export function set_combatCam(v) { return (combatCam = v); }
export function set_camPitch(v) { return (camPitch = v); }
export function set_carCamOff(v) { return (carCamOff = v); }
export function set_lastMouseLook(v) { return (lastMouseLook = v); }
export function set_mouseLocked(v) { return (mouseLocked = v); }
export function set_unlockQuiet(v) { return (unlockQuiet = v); }
export function set_adsWas(v) { return (adsWas = v); }
export function set_adsSince(v) { return (adsSince = v); }
export function set_camDist(v) { return (camDist = v); }
export function set_lookBack(v) { return (lookBack = v); }
export function set_lookBackWas(v) { return (lookBackWas = v); }
export function set_mouseSteer(v) { return (mouseSteer = v); }
export function set_mousePitchIn(v) { return (mousePitchIn = v); }
export function set_lastSteerT(v) { return (lastSteerT = v); }
export function set_scoped(v) { return (scoped = v); }
export function set_scopeFov(v) { return (scopeFov = v); }
// turning iamgod on also hands you every weapon, loaded (they stay yours after you turn it off, like a pickup)
export function maxHP() { return god ? 1000 : 100; }
export function set_god(v) {
  if (v === god) return god;
  const fraction = pl.hp / maxHP();
  god = v;
  pl.hurtT = 0;   // start the normal recovery delay when switching health pools, including after a match
  pl.hp = Math.min(maxHP(), fraction * maxHP());
  if (god) { unlockAllWeapons(); pl.reloadT = 0; }
  return god;
}
export function unlockAllWeapons() {
  for (const w of WEAPONS) {
    const inv = pl.inv[w.id];
    if (!inv) continue;
    inv.owned = true;
    if (!w.melee && w.mag) { inv.mag = Math.max(inv.mag, w.mag); inv.res = Math.max(inv.res, w.mag * 4); }
  }
}
export function set_cheatBuf(v) { return (cheatBuf = v); }
export function set_wheelHeli(v) { return (wheelHeli = v); }

export function toggleFreeCam() {
  freeCam.on = !freeCam.on;
  if (freeCam.on) {
    freeCam.pos.copy(camera.position);
    camera.getWorldDirection(_fcD);
    freeCam.yaw = Math.atan2(_fcD.x, _fcD.z); freeCam.pitch = Math.asin(THREE.MathUtils.clamp(-_fcD.y, -1, 1));
    freeCam.fov = Math.max(45, camera.fov); freeCam.keys = {};
    for (const k in keys) keys[k] = false;
    mouse.l = false; mouse.r = false;
  }
  ui.setFreeCamOn(freeCam.on);
}
export function updateFreeCam(dt) {
  const K = freeCam.keys, sp = (K.ShiftLeft || K.ShiftRight ? 32 : 10) * dt;
  const cp = Math.cos(freeCam.pitch);
  _fcD.set(Math.sin(freeCam.yaw) * cp, -Math.sin(freeCam.pitch), Math.cos(freeCam.yaw) * cp);
  const rx = -Math.cos(freeCam.yaw), rz = Math.sin(freeCam.yaw);
  const f = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0), r = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0), u = (K.KeyE ? 1 : 0) - (K.KeyQ ? 1 : 0);
  freeCam.pos.addScaledVector(_fcD, f * sp);
  freeCam.pos.x += -rx * r * sp; freeCam.pos.z += -rz * r * sp;
  freeCam.pos.y = Math.max(0.3, freeCam.pos.y + u * sp);
  if (K.KeyZ) freeCam.fov = Math.max(12, freeCam.fov - 40 * dt);   // zoom in
  if (K.KeyC) freeCam.fov = Math.min(95, freeCam.fov + 40 * dt);   // zoom out
  camState.pos.copy(freeCam.pos);
  camState.look.copy(freeCam.pos).add(_fcD);
  camera.position.copy(freeCam.pos);
  camera.lookAt(camState.look);
  skyDome.position.copy(camera.position);
  camera.fov = freeCam.fov; camera.updateProjectionMatrix();
}
export function buzzer() {
  if ((race && race.phase !== "left") || session.mode !== "foot" || onTrackPos(player.pos.x - TO.x, player.pos.z - TO.z)) return;
  const v = buildHeli([0x1d2a44, 0x8a1d1d, 0x2b2b30, 0xe6e6e3][buzzed.length % 4]);
  // first open patch (rotor clear of walls, poles and cars): ahead, then the sides, then behind
  const clear = (x, z) => !nearColliders(x, z, 6).some((c) => c.h > player.pos.y + 0.4 && x > c.x0 - 5 && x < c.x1 + 5 && z > c.z0 - 5 && z < c.z1 + 5) &&
    !vehicles.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < 5) && !traffic.some((t) => t.mode !== "off" && Math.hypot(t.pos.x - x, t.pos.z - z) < 4);
  let x = player.pos.x + Math.sin(player.heading) * 8, z = player.pos.z + Math.cos(player.heading) * 8;
  search: for (const dist of [8, 11, 14, 18])
    for (const da of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI]) {
      const a = player.heading + da, cx = player.pos.x + Math.sin(a) * dist, cz = player.pos.z + Math.cos(a) * dist;
      if (clear(cx, cz)) { x = cx; z = cz; break search; }
    }
  v.pos.set(x, landHeightAt(x, z, player.pos.y + 1), z); v.heading = player.heading;
  v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
  v.buzz = true;
  buzzed.push(v);
  while (buzzed.length > 2) { const o = buzzed.shift(); if (o !== car || session.mode === "foot") disposeVehicle(o); }
}
export function buildWeapon(w, mat, wood) {
  if (w.id === "axe") return buildAxeModel(mat, wood, mat === gunMat);   // R22: the CC0 battle axe (axe.js)
  // R15: the CC0 gun models (gun-models.js); the game's own metal gets each part's own colour
  const mdl = buildGunModel(w.id, mat, wood, mat === gunMat);
  if (mdl) return mdl;
  const g = new THREE.Group();
  const B = (sx, sy, sz, x, y, z, m = mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); g.add(b); };
  const C = (r0, r1, len, x, y, z, m = mat) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 10), m); c.position.set(x, y, z); g.add(c); };
  let tip = -0.2;
  switch (w.id) {
    case "bat": return buildBat();   // R15.7 the CC0 scanned bat (bat-model.js), the handle through the fist
    case "pistol": B(0.06, 0.21, 0.085, 0, -0.07, 0.055); B(0.055, 0.06, 0.15, 0, 0, -0.03); tip = -0.18; break;
    case "revolver": C(0.018, 0.018, 0.2, 0, -0.17, 0.075); C(0.042, 0.042, 0.075, 0, -0.04, 0.055); B(0.05, 0.07, 0.15, 0, 0.01, -0.03, wood); tip = -0.27; break;
    case "smg": B(0.06, 0.32, 0.09, 0, -0.1, 0.055); B(0.04, 0.06, 0.17, 0, -0.1, -0.07); C(0.014, 0.014, 0.1, 0, -0.31, 0.07); B(0.05, 0.06, 0.13, 0, 0, -0.03); tip = -0.36; break;
    case "rifle": B(0.06, 0.42, 0.1, 0, -0.13, 0.06); C(0.016, 0.016, 0.28, 0, -0.48, 0.075); B(0.045, 0.07, 0.17, 0, -0.17, -0.06);
      B(0.05, 0.24, 0.09, 0, 0.18, 0.045); B(0.05, 0.06, 0.13, 0, 0, -0.03); B(0.025, 0.1, 0.04, 0, -0.12, 0.13); tip = -0.62; break;
    case "shotgun": C(0.026, 0.026, 0.62, 0, -0.32, 0.075); B(0.065, 0.16, 0.07, 0, -0.3, 0.025, wood); B(0.06, 0.2, 0.09, 0, -0.03, 0.06);
      B(0.055, 0.26, 0.1, 0, 0.2, 0.035, wood); tip = -0.63; break;
    case "sniper": B(0.055, 0.42, 0.09, 0, -0.12, 0.055); C(0.015, 0.015, 0.5, 0, -0.57, 0.065); C(0.032, 0.032, 0.24, 0, -0.13, 0.15);
      B(0.05, 0.3, 0.1, 0, 0.2, 0.035); B(0.04, 0.05, 0.12, 0, -0.08, -0.06); B(0.05, 0.06, 0.13, 0, 0, -0.03); tip = -0.82; break;
    case "rpg": {
      const olive = new THREE.MeshStandardMaterial({ color: 0x4a5634, roughness: 0.6, metalness: 0.3 });
      C(0.06, 0.06, 1.05, 0, -0.32, 0.1, olive);                          // the tube
      C(0.075, 0.06, 0.14, 0, 0.2, 0.1, olive);                          // rear flare
      C(0.075, 0.075, 0.08, 0, -0.84, 0.1, mat);                         // muzzle ring
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 10), new THREE.MeshStandardMaterial({ color: 0x6b6f3a, roughness: 0.5 }));
      head.rotation.x = Math.PI; head.position.set(0, -0.98, 0.1); g.add(head);   // a rocket loaded, warhead out
      B(0.05, 0.12, 0.06, 0, -0.02, 0.03); B(0.05, 0.11, 0.06, 0, -0.32, 0.02);   // grips
      B(0.04, 0.08, 0.1, 0, -0.2, 0.19);                                  // sight
      g.userData.warhead = head;
      tip = -1.05; break;
    }
    default: break;
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, tip, 0.07);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  return g;
}
export function addTracer(a, b, fromNet) {
  if (!fromNet) shotHazards(a, b);   // explosive barrels and gas pumps on the bullet's path (chain-boom.js)
  if (!fromNet && online() && netShots.length < 60)
    netShots.push(Math.round(a.x * 10) / 10, Math.round(a.y * 10) / 10, Math.round(a.z * 10) / 10, Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10, Math.round(b.z * 10) / 10);
  const k = trHead; trHead = (trHead + 1) % TRACERS;
  // only the leading third of the path, like a real streak
  trPos.set([a.x + (b.x - a.x) * 0.55, a.y + (b.y - a.y) * 0.55, a.z + (b.z - a.z) * 0.55, b.x, b.y, b.z], k * 6);
  trLife[k] = 0.07;
}
// big: a shotgun shell; mag: a dropped magazine (stage 14.3), which falls rather than flies and stays a little longer
export function ejectCasing(x, y, z, rx, rz, big, mag) {
  const i = casHead, c = cas[casHead]; casHead = (casHead + 1) % CAS;
  c.p.set(x, y, z);
  if (mag) { c.v.set(rx * 0.3, -0.2, rz * 0.3); c.w.set(rr2(-3, 3), rr2(-1, 1), rr2(-3, 3)); c.life = 6; c.s = 4.2; }
  else { c.v.set(rx * rr2(1.6, 2.6) + rr2(-0.4, 0.4), rr2(1.8, 3), rz * rr2(1.6, 2.6) + rr2(-0.4, 0.4)); c.w.set(rr2(-20, 20), rr2(-20, 20), rr2(-20, 20)); c.life = 3.5; c.s = big ? 2.2 : 1; }
  casMesh.setColorAt(i, _c.setHex(mag ? 0x24262b : big ? 0xb3261e : 0xd9a63a));
  if (casMesh.instanceColor) casMesh.instanceColor.needsUpdate = true;
}
export function updateCasings(dt) {
  for (let i = 0; i < CAS; i++) {
    const c = cas[i];
    if (c.life <= 0) continue;
    c.life -= dt;
    if (c.life <= 0) { casMesh.setMatrixAt(i, zeroM); continue; }
    c.v.y -= 9.8 * dt;
    c.p.addScaledVector(c.v, dt);
    const g = landHeightAt(c.p.x, c.p.z, c.p.y + 0.1) + 0.008;
    if (c.p.y < g) {   // bounce, then roll to a stop
      c.p.y = g;
      if (c.v.y < -0.6) { c.v.y = -c.v.y * 0.32; c.v.x *= 0.55; c.v.z *= 0.55; c.w.multiplyScalar(0.5); }
      else { c.v.set(c.v.x * 0.9, 0, c.v.z * 0.9); c.w.multiplyScalar(0.85); }
    }
    c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; c.r.z += c.w.z * dt;
    _cs.setScalar(c.s);
    casMesh.setMatrixAt(i, _cm.compose(c.p, _cq.setFromEuler(c.r), _cs));
  }
  casMesh.instanceMatrix.needsUpdate = true;
}
export function bulletHole(h, d) {
  if (h.obj === WATER_HIT) { splash(h.point.x, h.point.y, h.point.z, 4, 0.35); return; }   // no hole in water: a splash
  if (h.kind === "ground") _hn.set(0, 1, 0);
  else if (h.kind === "wall") {   // which face of the box did it hit?
    const c = h.obj, P = h.point;
    const ds = [[P.x - c.x0, -1, 0], [c.x1 - P.x, 1, 0], [P.z - c.z0, 0, -1], [c.z1 - P.z, 0, 1], [Math.abs(c.h - P.y), 0, 0]];
    ds.sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]));
    if (ds[0].length === 3 && ds[0][1] === 0 && ds[0][2] === 0) _hn.set(0, 1, 0); else _hn.set(ds[0][1], 0, ds[0][2]);
  } else return;
  _hp.copy(h.point).addScaledVector(_hn, 0.012);
  _cq.setFromUnitVectors(_hz, _hn);
  _cs.setScalar(rr2(0.7, 1.2));
  holeMesh.setMatrixAt(holeHead, _cm.compose(_hp, _cq, _cs));
  holeHead = (holeHead + 1) % HOLES;
  holeMesh.instanceMatrix.needsUpdate = true;
}
// dir: which way the shot went (the flash shoots out along it); size: how big a gun it is (stage 14.3)
export function muzzleFlash(p, big, kind, dir, size) {
  sfxShot(p, kind || (big ? "shotgun" : "pistol"));
  const sz = size || (big ? 1.6 : 1);
  muzzleLight.position.copy(p); muzzleLight.intensity = 2.4 + sz * 1.6; muzzleT = 0.05;
  const m = flashes[flHead]; flHead = (flHead + 1) % flashes.length;
  m.position.copy(p); m.visible = true; m.userData.t = m.userData.t0 = 0.035 + sz * 0.012; m.userData.s = sz * rr2(0.85, 1.15);
  m.scale.setScalar(m.userData.s);
  const cone = m.children[0];
  if (dir) { m.quaternion.setFromUnitVectors(_fy, dir); m.rotateY(rr2(0, Math.PI)); cone.visible = true; cone.scale.set(1, rr2(0.8, 1.3), 1); }
  else cone.visible = false;
}
export function updateFx(dt) {
  for (let k = 0; k < TRACERS; k++) {
    if (trLife[k] <= 0) continue;
    trLife[k] -= dt;
    if (trLife[k] <= 0) trPos.fill(0, k * 6, k * 6 + 6);
  }
  trGeo.attributes.position.needsUpdate = true;
  for (const m of flashes) if (m.visible) {
    m.userData.t -= dt;
    if (m.userData.t <= 0) m.visible = false;
    else m.scale.setScalar(m.userData.s * (0.55 + 0.45 * m.userData.t / m.userData.t0));   // blooms out, then shrinks away
  }
  muzzleT -= dt; if (muzzleT <= 0) muzzleLight.intensity = 0;
  updateCasings(dt);
}
// ---- ray tests
export function raySphere(o, d, cx, cy, cz, r) {
  const ox = o.x - cx, oy = o.y - cy, oz = o.z - cz;
  const b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c;
  if (disc < 0) return Infinity;
  const s = Math.sqrt(disc);
  const t = -b - s;
  return t > 0 ? t : -b + s > 0 ? 0.001 : Infinity;
}
export function rayBox(o, d, x, z, h, hw, y0, y1, hl) {   // oriented box, yaw h
  const c = Math.cos(h), s = Math.sin(h);
  const dx = o.x - x, dz = o.z - z;
  const lo = [dx * c - dz * s, o.y, dx * s + dz * c];
  const ld = [d.x * c - d.z * s, d.y, d.x * s + d.z * c];
  const mn = [-hw, y0, -hl], mx = [hw, y1, hl];
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ld[i]) < 1e-8) { if (lo[i] < mn[i] || lo[i] > mx[i]) return Infinity; continue; }
    let a = (mn[i] - lo[i]) / ld[i], b = (mx[i] - lo[i]) / ld[i];
    if (a > b) { const q = a; a = b; b = q; }
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return Infinity;
  }
  return t0 > 0 ? t0 : 0.001;
}
export function personHit(o, d, pos, down, who) {
  if (down) return raySphere(o, d, pos.x, pos.y + 0.25, pos.z, 0.55);
  const st = who && who.stc;   // P2: crouched or prone (the player, or a friend's proxy): a lower, or a flat, target
  if (st && (st[0] > 0.01 || st[1] > 0.01)) return stanceHit(o, d, pos, who.heading || 0, st[0], st[1]);
  return Math.min(raySphere(o, d, pos.x, pos.y + 0.6, pos.z, 0.33), raySphere(o, d, pos.x, pos.y + 1.25, pos.z, 0.36),
    raySphere(o, d, pos.x, pos.y + 1.68, pos.z, 0.17));
}
// first thing a ray hits: person, player, vehicle, traffic car, building or ground
export function rayHit(o, d, maxD, shooter, skipVeh) {
  let best = maxD, kind = null, obj = null;
  for (const p of peds) {
    if (p === shooter || p.seat > 0) continue;
    if (Math.abs(p.pos.x - o.x) > maxD || Math.abs(p.pos.z - o.z) > maxD) continue;
    const t = personHit(o, d, p.pos, p.state === "down");
    if (t < best) { best = t; kind = "ped"; obj = p; }
  }
  if (shooter !== "player" && session.mode === "foot") {
    _pst.stc[0] = STANCE.c; _pst.stc[1] = STANCE.p; _pst.heading = player.heading;
    const t = personHit(o, d, player.pos, player.down > 0, _pst);
    if (t < best) { best = t; kind = "player"; obj = player; }
  }
  for (const v of remoteVehs.length ? vehicles.concat(remoteVehs) : vehicles) {
    if (v === skipVeh) continue;
    const t = rayBox(o, d, v.pos.x, v.pos.z, v.heading, v.halfW, v.pos.y, v.pos.y + v.bodyY + (v.isBike ? 0.5 : v.isHeli ? 1.6 : 0.95), v.halfL);
    if (t < best) { best = t; kind = "veh"; obj = v; }
  }
  for (const p of remoteTargets) {
    if (Math.abs(p.pos.x - o.x) > maxD || Math.abs(p.pos.z - o.z) > maxD) continue;
    if (p.pvp && ghostPeer(p)) continue;   // 40.2: a passive friend (or me passive): shots pass through
    const t = personHit(o, d, p.pos, p.state === "down", p);
    if (t < best) { best = t; kind = "ped"; obj = p; }
  }
  {   // police helicopters
    const ph = rayPoliceHeli(o, d, best, shooter);
    if (ph) { best = ph.t; kind = "pheli"; obj = ph.h; }
  }
  for (const tr of traffic) {
    if (tr.mode === "off") continue;
    if (Math.abs(tr.pos.x - o.x) > maxD + 6 || Math.abs(tr.pos.z - o.z) > maxD + 6) continue;
    const b = tr.type.body, u = tr.type.up;
    const y0 = NEWMAP ? tr.pos.y || 0 : 0;   // (stage 27 hills: the box sits where the car is drawn)
    const t = rayBox(o, d, tr.pos.x, tr.pos.z, tr.heading, b[0] / 2, y0, y0 + Math.max(b[3] + b[1] / 2, u[3] + u[1] / 2), b[2] / 2);
    if (t < best) { best = t; kind = "traffic"; obj = tr; }
  }
  // buildings / props: march the ray through the collider grid
  const flat = Math.hypot(d.x, d.z);
  if (flat > 1e-4) {
    for (let s = 0; s < best * flat; s += 2.5) {
      const x = o.x + (d.x / flat) * s, z = o.z + (d.z / flat) * s;
      for (const c of nearColliders(x, z, 2.6)) {
        let t0 = 0, t1 = best;
        if (Math.abs(d.x) > 1e-8) { let a = (c.x0 - o.x) / d.x, b = (c.x1 - o.x) / d.x; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
        else if (o.x < c.x0 || o.x > c.x1) continue;
        if (Math.abs(d.z) > 1e-8) { let a = (c.z0 - o.z) / d.z, b = (c.z1 - o.z) / d.z; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
        else if (o.z < c.z0 || o.z > c.z1) continue;
        // the height too (a box from y0 to h): a shot passes under a roof slab or a rail and over a wall, but one coming
        // down onto a top (a roof, a wall top, a crate: shooting down from the deathmatch yard's roofs, R12) or up into
        // an underside stops there (it used to test only the side it came in by, so it went through tops)
        const cy0 = c.y0 || 0;
        if (Math.abs(d.y) > 1e-8) { let a = (cy0 - o.y) / d.y, b = (c.h - o.y) / d.y; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
        else if (o.y < cy0 || o.y >= c.h) continue;
        if (t0 <= t1 && t0 > 0 && t0 < best) { best = t0; kind = "wall"; obj = c; }
      }
      if (kind === "wall" && s > best * flat) break;
    }
  }
  if (d.y < -1e-4) { const t = -o.y / d.y; if (t > 0 && t < best) { best = t; kind = "ground"; obj = null; } }
  if (Math.abs(d.y) > 1e-4) {   // stage 28: a shot into the water (from above or from under it) stops at the surface
    const t = (WATER_Y - o.y) / d.y;
    if (t > 0 && t < best && waterAt(o.x + d.x * t, o.z + d.z * t)) { best = t; kind = "ground"; obj = WATER_HIT; }
  }
  _rh.kind = kind; _rh.obj = obj; _rh.t = best;
  _rh.point.copy(o).addScaledVector(d, best);
  return _rh;
}
// ---- damage to the player
export function playerHurt(amt, fx, fz, allowRescue = true) {
  if (session.mode === "drive" && car.racing) return;
  if (overlayT > 0 || amt <= 0) return;
  // The cheat now uses a real tenfold health pool, with normal damage.
  const absorbed = Math.min(pl.armor, amt * 0.65);
  pl.armor -= absorbed;
  pl.hp -= amt - absorbed;
  pl.hurtT = 0;
  pl.flash = Math.min(1, pl.flash + amt / 35);
  if (pl.react < 0.12) { pl.react = 0.3; pl.reactKind = amt > 14 ? "head" : "body"; pl.reactSide = Math.random() < 0.5 ? 1 : -1; }
  if (pl.hp <= 0) { pl.hp = 0; if (!allowRescue || !tryRescue()) wasted(); }
}
// ---- reactions
export function provoke(p) {
  if (p.seat > 0 || p.worker || p.state === "down" || p.state === "getup") return;
  if (p.cop) { p.angry = true; if (law.stars > 0) p.state = "cop"; return; }
  p.mad = 12;
  if (fofProvoke(p)) return;   // R24: street people fight or flee (npc-fof.js)
  if (p.fighter) { if (p.state !== "fight") { p.state = "fight"; p.fightT = 0; p.fs = "approach"; } }
  else scarePed(p, p.pos.x - player.pos.x, p.pos.z - player.pos.z, rr2(4, 7));
}
export function hitPed(p, dmg, dx, dz, byPlayer, gunshot = false) {
  if (byPlayer && p.mg?.canDamage && !p.mg.canDamage(p)) return;
  if (p.remote && p.pvp && ghostPeer(p)) return;   // 40.2: either of us passive: no hit, no blood
  if (p.remote && p.pvp) {   // another player: their game takes the hit
    netDirect(p.peer.id, { k: "pvp", gunshot, d: Math.round(dmg), dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100 });
    for (let i = 0; i < 3; i++) spawnP(p.pos.x, p.pos.y + 1.2, p.pos.z, dx * 2 + rr2(-1, 1), rr2(0.5, 1.8), dz * 2 + rr2(-1, 1), rr2(0.08, 0.16), 0.35, 0x7a1414);
    return;
  }
  if (p.remote) {   // one of a friend's officers: their game takes the hit
    netDirect(p.peer.id, { k: "cophit", i: p.idx, d: Math.round(dmg), dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100 });
    for (let i = 0; i < 3; i++) spawnP(p.pos.x, 1.2, p.pos.z, dx * 2 + rr2(-1, 1), rr2(0.5, 1.8), dz * 2 + rr2(-1, 1), rr2(0.08, 0.16), 0.35, 0x7a1414);
    if (byPlayer && !p.noCrime) crime("ramcop", true);   // you attacked an officer right in front of them (not a shared guard: guards-net.js)
    return;
  }
  if (p.state === "down" && p.ko) return;
  if (p.mg?.absorb) dmg = p.mg.absorb(p, dmg);
  p.hp -= dmg;
  p.flinch = 0.25;
  p.react = 0.32; p.reactKind = Math.random() < 0.3 ? "head" : "body"; p.reactSide = Math.random() < 0.5 ? 1 : -1;
  const kb = Math.min(3, 0.8 + dmg * 0.035); p.kbx = dx * kb; p.kbz = dz * kb;   // bigger guns shove harder
  for (let i = 0; i < 4; i++)
    spawnP(p.pos.x, 1.2, p.pos.z, dx * 2 + rr2(-1, 1), rr2(0.5, 1.8), dz * 2 + rr2(-1, 1), rr2(0.08, 0.16), 0.35, 0x7a1414);
  if (p.hp <= 0) {
    knockPed(p, dx * 4, dz * 4, 14);   // > 13 => knocked out cold, an ambulance will come
    p.ko = true; p.koT = 0;
    if (byPlayer) crime(p.cop ? "copkill" : "hitped");
  } else {
    if (byPlayer) crime(p.cop ? "ramcop" : "hitped");
    provoke(p);
  }
}
export function applyHit(h, dmg, dir, byPlayer) {
  if (byPlayer && godOn()) dmg *= 2;
  const hs = h.kind === "ped" && h.obj.state !== "down" &&
    (h.obj.stc && (h.obj.stc[0] > 0.01 || h.obj.stc[1] > 0.01) ? stanceHead(h.point, h.obj.pos, h.obj.heading || 0, h.obj.stc[0], h.obj.stc[1]) : h.point.y - h.obj.pos.y > 1.53);
  if (hs) {   // headshot (a crouched or prone friend's head sits lower, or out in front)
    for (let i = 0; i < 10; i++) spawnP(h.point.x, h.point.y, h.point.z, dir.x * 3 + rr2(-1.5, 1.5), rr2(0.5, 2.5), dir.z * 3 + rr2(-1.5, 1.5), rr2(0.08, 0.18), 0.5, 0x8a1010);
    if (byPlayer) { flash("HEADSHOT", "#ff6b5c", 0.8); pl.hitMark = 0.25; }
    dmg = 1000;
  }
  if (h.kind === "ped") hitPed(h.obj, dmg, dir.x, dir.z, byPlayer, byPlayer);
  else if (h.kind === "player") playerHurt(dmg, h.point.x, h.point.z);
  else if (h.kind === "veh" && h.obj.raceSkinOn && raceShot(h.obj, h.point)) { /* tyres / bodywork on the raceway */ }
  else if (h.kind === "veh") {
    damageVehicle(h.obj, dmg * 0.04, h.point.x, h.point.z, byPlayer);
    shootGlass(h.obj, h.point, dir);   // stage 15.5: the window it really hits shatters (glass-break.js)
    if (byPlayer && h.obj.kind === "police") crime("ramcop");
  } else if (h.kind === "pheli") {
    damagePoliceHeli(h.obj, dmg, byPlayer, h.point.x, h.point.y, h.point.z);
  } else if (h.kind === "traffic") {
    trafficOccupantHit(h.obj, h.point, dir, byPlayer);
    damageTraffic(h.obj, dmg * 0.1);
    shootTrafficGlass(h.obj, h.point, dir);   // stage 15.5b: traffic windows break too (traffic-glass.js)
  } else if (h.kind === "wall" || h.kind === "ground") impactFx(h, dir, dmg);
  if (h.kind === "veh" || h.kind === "traffic") metalFx(h, dir, dmg);
}
// stage 14.3 bullet impacts: a dust puff off concrete and asphalt (kicked back toward the shooter), a couple of quick
// sparks; metal throws a spray of bright sparks. Bigger rounds kick up more. All from the shared particle pool.
export function impactFx(h, dir, dmg = 20) {
  if (h.obj?.yardMetal) return metalFx(h, dir, dmg);
  if (h.obj === WATER_HIT) { splash(h.point.x, h.point.y, h.point.z, 5, 0.4 + dmg / 120); return; }
  const P = h.point, big = dmg >= 60 ? 2 : dmg >= 25 ? 1.4 : 1, gr = h.kind === "ground";
  const bx = -dir.x, bz = -dir.z;   // back out of the surface, toward where the shot came from
  const n = 2 + Math.round(big);
  for (let i = 0; i < n; i++)   // dust
    spawnP(P.x + bx * 0.06, P.y + 0.03, P.z + bz * 0.06, bx * rr2(0.6, 1.6) + rr2(-0.5, 0.5), rr2(gr ? 0.9 : 0.3, gr ? 1.8 : 1.1), bz * rr2(0.6, 1.6) + rr2(-0.5, 0.5),
      rr2(0.1, 0.2) * big, rr2(0.45, 0.7), gr ? 0x8f8a80 : 0xb8b2a8, 0.8);
  for (let i = 0; i < 2; i++)   // sparks / chips
    spawnP(P.x + bx * 0.04, P.y + 0.02, P.z + bz * 0.04, bx * rr2(2.5, 5) + rr2(-1.5, 1.5), rr2(1, 3.5), bz * rr2(2.5, 5) + rr2(-1.5, 1.5), rr2(0.03, 0.05), rr2(0.12, 0.22), i ? 0xffc06a : 0x5a5650);
}
export function metalFx(h, dir, dmg = 20) {
  const P = h.point, n = dmg >= 60 ? 6 : dmg >= 25 ? 5 : 4;
  for (let i = 0; i < n; i++)
    spawnP(P.x - dir.x * 0.05, P.y, P.z - dir.z * 0.05, -dir.x * rr2(1, 4) + rr2(-2.5, 2.5), rr2(0.8, 3.5), -dir.z * rr2(1, 4) + rr2(-2.5, 2.5), rr2(0.03, 0.06), rr2(0.12, 0.28), 0xffd07a);
}
// gunfire makes the street scatter; a few hard cases join in
export function shotsHeard(x, z, byPlayer) {
  for (const p of peds) {
    if (p.seat > 0 || p.cop || p.worker || p.state === "down" || p.state === "fight") continue;
    const d = Math.hypot(p.pos.x - x, p.pos.z - z);
    if (d > 28) continue;
    if (fofShots(p, x, z, byPlayer, d)) continue;   // R24: fight or flight, shot-at people sprint for cover (npc-fof.js)
    if (byPlayer && p.armed && d < 18 && Math.random() < 0.35) { p.mad = 12; p.state = "fight"; p.fightT = 0; p.fs = "approach"; }
    else scarePed(p, p.pos.x - x, p.pos.z - z, rr2(4, 8));
  }
  if (byPlayer) crime("shots");
}
// 40.2: a friend I can't hurt right now (either of us passive): bullets pass through, no lock-on, no hit
export const ghostPeer = (p) => !!(p && p.remote && p.pvp && p.peer && passiveBlocks(p.peer.id));
export function targetables() {
  const out = [];
  for (const p of peds) if (p.seat === 0 && !(p.state === "down" && p.ko)) out.push({ pos: p.pos, ped: p });
  for (const p of remoteTargets) if (p.state !== "down" && !ghostPeer(p)) out.push({ pos: p.pos, ped: p });
  return out;
}
// lock-on: the target nearest the cursor on screen (or nearest ahead for keyboard play)
export function findLock(useCursor) {
  const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
  let best = null, bs = useCursor ? 150 : 1e9;
  const W = mount.clientWidth, H = mount.clientHeight;
  const from = session.mode === "foot" ? player.pos : car.pos;
  for (const tg of targetables()) {
    const dx = tg.pos.x - from.x, dz = tg.pos.z - from.z, d = Math.hypot(dx, dz);
    if (d > 45 || d < 0.5) continue;
    let score;
    if (useCursor) {
      _scr.set(tg.pos.x, tg.pos.y + 1.2, tg.pos.z).project(camera);
      if (_scr.z > 1) continue;
      score = Math.hypot((_scr.x * 0.5 + 0.5) * W - mouse.x, (-_scr.y * 0.5 + 0.5) * H - mouse.y);
    } else {
      const cos = (dx * fx + dz * fz) / d;
      if (cos < 0.8) continue;
      score = d * (2 - cos) + (tg.ped.state === "fight" || tg.ped.cop ? -15 : 0);   // threats first
    }
    if (score < bs && hasLOS(from, tg.pos)) { bs = score; best = tg; }
  }
  return best;
}
export function aimPoint(out) {
  set_aimObj(null);
  if (raceLock && car.racing && raceLock.v.raceSkin) return tyreWorld(raceLock.v, raceLock.k, out);
  if (pl.lock) return out.set(pl.lock.pos.x, pl.lock.pos.y + 1.15, pl.lock.pos.z);
  if (mouse.in || scoped) {
    if (scoped) _ndc.set(0, 0);
    else _ndc.set((mouse.x / mount.clientWidth) * 2 - 1, -(mouse.y / mount.clientHeight) * 2 + 1);
    raycaster.setFromCamera(_ndc, camera);
    const h = rayHit(raycaster.ray.origin, raycaster.ray.direction, 140, "player", riding ? (net.peers.get(riding.id) || {}).veh : session.mode !== "foot" ? car : null);
    if (h.kind === "player") return out.copy(raycaster.ray.origin).addScaledVector(raycaster.ray.direction, 60);
    if (h.kind === "traffic" || h.kind === "veh") set_aimObj(h.obj);
    return out.copy(h.point);
  }
  const from = session.mode === "foot" ? player.pos : car.pos;
  return out.set(from.x + Math.sin(player.heading) * 30, 1.2, from.z + Math.cos(player.heading) * 30);
}
export function findAuto(range, melee, threatOnly) {
  const onFoot = session.mode === "foot";
  const from = onFoot ? player.pos : car.pos;
  if (melee) {   // where you're heading (or pushing the stick), not where the camera looks
    const v = player.vel.length() > 1 ? player.vel : null;
    _cf.set(v ? v.x : Math.sin(player.heading), 0, v ? v.z : Math.cos(player.heading)).normalize();
  } else { camera.getWorldDirection(_cf); _cf.y = 0; _cf.normalize(); }
  const minCos = melee ? 0.15 : onFoot ? 0.5 : 0.05;
  let best = null, bs = 1e9;
  for (const p of remoteTargets.length ? peds.concat(remoteTargets) : peds) {
    if (!canTarget(p)) continue;
    const dx = p.pos.x - from.x, dz = p.pos.z - from.z, d = Math.hypot(dx, dz);
    if (d > range || d < 0.3) continue;
    const cos = (dx * _cf.x + dz * _cf.z) / d, th = isThreat(p);
    if (threatOnly && !th) continue;
    if (p.pvp && !th) continue;   // friends are only auto-targeted once they've hit you
    if (p.pvp && ghostPeer(p)) continue;   // 40.2: passive
    if (cos < minCos && !(th && d < (melee ? 3.2 : 14))) continue;    // threats close by count from any side
    const score = d * (1.8 - cos) - (th ? (melee ? 3 : 30) : 0);
    if (score < bs && (melee || hasLOS(from, p.pos))) { bs = score; best = p; }
  }
  return best ? { pos: best.pos, ped: best } : null;
}

export function init() {
  /* =====================================================================
     COMBAT — health + armour, fists and three guns, real ray hits against
     people, vehicles and buildings. Some pedestrians fight back (a few are
     armed); police open fire from two stars.
     ===================================================================== */
  WEAPONS = [
    { id: "fists", name: "FISTS", melee: true },
    { id: "bat", name: "BASEBALL BAT", melee: true },
    { id: "pistol", name: "PISTOL", dmg: 34, rate: 3.4, mag: 12, spread: 0.012, range: 75, pellets: 1, auto: false, reload: 1.3, kick: 0.28, shake: 0.05, rec: 14, flip: 0.5, climb: 1, flash: 0.9 },
    { id: "revolver", name: "REVOLVER", dmg: 72, rate: 1.5, mag: 6, spread: 0.007, range: 90, pellets: 1, auto: false, reload: 2.2, kick: 0.6, shake: 0.12, rec: 8, flip: 0.45, climb: 1, flash: 1.35 },
    { id: "smg", name: "SMG", dmg: 17, rate: 11, mag: 30, spread: 0.032, range: 60, pellets: 1, auto: true, reload: 1.8, kick: 0.15, shake: 0.03, rec: 17, flip: 0.35, climb: 0.11, flash: 0.75 },
    { id: "rifle", name: "ASSAULT RIFLE", dmg: 27, rate: 8.5, mag: 30, spread: 0.014, range: 120, pellets: 1, auto: true, reload: 2.1, kick: 0.2, shake: 0.045, long: true, rec: 14, flip: 0.3, climb: 0.15, flash: 1 },
    { id: "shotgun", name: "SHOTGUN", dmg: 13, rate: 1.1, mag: 6, spread: 0.085, range: 30, pellets: 8, auto: false, reload: 2.4, kick: 0.5, shake: 0.18, long: true, rec: 7, flip: 0.45, climb: 1, flash: 1.7, pump: true },
    { id: "sniper", name: "SNIPER RIFLE", dmg: 130, rate: 0.75, mag: 5, spread: 0.0015, range: 240, pellets: 1, auto: false, reload: 2.8, kick: 0.8, shake: 0.2, long: true, rec: 6, flip: 0.24, climb: 1, flash: 1.6, pump: true },
    { id: "rpg", name: "ROCKET LAUNCHER", dmg: 0, rate: 0.9, mag: 1, spread: 0.002, range: 220, pellets: 1, auto: false, reload: 2.2, kick: 1.3, shake: 0.45, long: true, rocket: true, rec: 5, flip: 0.12, climb: 1, flash: 2 },
    { id: "axe", name: "BATTLE AXE", melee: true },   // R22 (axe.js): last, so online weapon numbers don't move
  ];
  WI = Object.fromEntries(WEAPONS.map((w, i) => [w.id, i]));
  pl = {
    hp: 100, armor: 0, hurtT: 9, flash: 0, wi: WI.pistol, cool: 0, reloadT: 0, aimT: 0, recoil: 0,
    // you start with fists and a loaded pistol in hand
    inv: Object.fromEntries(WEAPONS.map((w) => [w.id, { owned: w.id !== "revolver" && w.id !== "sniper" && w.id !== "bat" && w.id !== "axe", mag: 0, res: 0 }])),   // R15.7: the bat only off the street
    lock: null, lockHold: 0, lockGone: 0, manualT: 0, hitMark: 0,
    atk: null, atkId: 0, combo: 0, comboT: 0, queued: false, block: false, guardT: 0,
    dodgeT: 0, dodgeCD: 0, dvx: 0, dvz: 0, hbPrev: false,
    react: 0, reactKind: "head", reactSide: 1, kbx: 0, kbz: 0,
    stam: 1, stamT: 0, sprint: false, recoilCam: 0, recoilSide: 0,
  };
  mouse = { x: 0, y: 0, l: false, r: false, in: false };
  camYaw = 0, hitStop = 0, lastBrawlAtk = -9, combatCam = 0;
  // mouse-look camera (click the game to capture the mouse; Esc releases it)
  camPitch = 0.05, carCamOff = 0, lastMouseLook = -9, mouseLocked = false, unlockQuiet = false, wheelVec = { x: 0, y: 0 };
  mouseLook = () => mouseLocked && ui.cfgRef.current.mouseCam;
  // GTA-style camera: V cycles distance / first person, hold C to look back, LMB steers with the mouse,
  // sniper scope zooms with the wheel, F2 free camera
  adsWas = false, adsSince = 0;
  _orb = new THREE.Vector3();
  camDist = 1, lookBack = false, lookBackWas = false, mouseSteer = 0, mousePitchIn = 0, lastSteerT = -9, scoped = false, scopeFov = 22;
  freeCam = { on: false, pos: new THREE.Vector3(), yaw: 0, pitch: 0, fov: 60, keys: {} };
  _fcD = new THREE.Vector3();
  curW = () => WEAPONS[pl.wi];
  god = false, cheatBuf = "";
  godOn = () => god && !(race && race.phase !== "left") && !(session.mode === "drive" && car.racing);
  buzzed = [];
  // helicopter pilot weapons (picked from the wheel like any other)
  HELI_W = [{ id: "hminigun", name: "MINIGUN" }, { id: "hmissile", name: "HOMING MISSILES" }];
  hw = { sel: 0, cool: 0, spin: 0, cand: null, candY: 0, lockT: 0, lock: null, lockY: 0, lost: 0, side: 1 };   // cand/lock: the missile lock, shared by both launchers
  wheelHeli = false;
  // starting kit: bat, pistol, SMG, rifle and shotgun with plenty of ammo (revolver + sniper are out in the city)
  START_AMMO = { pistol: 180, smg: 300, rifle: 270, shotgun: 54, rpg: 30 };   // P7: more to start with (was 120 / 210 / 180 / 36 / 24)
  for (const w of WEAPONS) if (START_AMMO[w.id]) { pl.inv[w.id].mag = w.mag; pl.inv[w.id].res = START_AMMO[w.id]; }
  // ---- weapon models (built along the forearm: barrel toward local -y, top of the gun toward +z)
  gunMat = new THREE.MeshStandardMaterial({ color: 0x1b1d22, metalness: 0.7, roughness: 0.35 });
  woodMat = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.55 });
  gunGroup = new THREE.Group();
  gunGroup.position.y = -0.25;
 // in the left hand
  player.rig.foreL.add(gunGroup);
  gunModels = WEAPONS.map((w) => {
    if (w.id === "fists") return null;
    const g = buildWeapon(w, gunMat, woodMat);
    g.visible = false;
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    gunGroup.add(g);
    return g;
  });
  // ---- effects: tracers, muzzle flashes, hit markers
  TRACERS = 40;
  trPos = new Float32Array(TRACERS * 6);
  trGeo = new THREE.BufferGeometry();
  trGeo.setAttribute("position", new THREE.BufferAttribute(trPos, 3).setUsage(THREE.DynamicDrawUsage));
  trMat = new THREE.LineBasicMaterial({ color: new THREE.Color(1.8, 1.5, 0.9), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
  trLines = new THREE.LineSegments(trGeo, trMat);
  trLines.frustumCulled = false;
  scene.add(trLines);
  trLife = new Float32Array(TRACERS);
  trHead = 0;
  flashGeo = new THREE.SphereGeometry(0.16, 8, 6);
  flashes = [];
  // a forward tongue of flame (stage 14.3): two crossed flat cones out along the shot
  const tongue = new THREE.ConeGeometry(0.075, 0.5, 4, 1, true); tongue.translate(0, 0.25, 0);
  _fy = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 10; i++) {
    const fm = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.2, 0.9), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
    const m = new THREE.Mesh(flashGeo, fm);
    const c = new THREE.Mesh(tongue, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.6, 0.5), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.add(c);
    m.visible = false; m.userData.t = 0;
    scene.add(m);
    flashes.push(m);
  }
  flHead = 0;
  // spent casings: eject, spin, bounce and settle
  CAS = 40;
  casMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.032, 6), new THREE.MeshStandardMaterial({ color: 0xd9a63a, metalness: 0.85, roughness: 0.3 }), CAS);
  casMesh.frustumCulled = false;
 casMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
 scene.add(casMesh);
  cas = [];
  for (let i = 0; i < CAS; i++) { cas.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), life: 0, s: 1 }); casMesh.setMatrixAt(i, zeroM); }
  casHead = 0;
  _cq = new THREE.Quaternion(), _cm = new THREE.Matrix4(), _cs = new THREE.Vector3();
  // bullet holes on walls and the street
  HOLES = 90;
  holeTex = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const g = cv.getContext("2d"), gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    gr.addColorStop(0, "rgba(8,8,10,1)"); gr.addColorStop(0.3, "rgba(20,18,18,0.9)"); gr.addColorStop(0.55, "rgba(60,55,50,0.45)"); gr.addColorStop(1, "rgba(60,55,50,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  })();
  holeMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.16),
    new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), HOLES);
  holeMesh.frustumCulled = false;
 scene.add(holeMesh);
  for (let i = 0; i < HOLES; i++) holeMesh.setMatrixAt(i, zeroM);
  holeHead = 0;
  _hn = new THREE.Vector3(), _hz = new THREE.Vector3(0, 0, 1), _hp = new THREE.Vector3();
  // the muzzle lights up its surroundings for a frame or two
  muzzleLight = new THREE.PointLight(0xffb060, 0, 9, 2);
  scene.add(muzzleLight);
  muzzleT = 0;
  _rh = { kind: null, obj: null, t: 0, point: new THREE.Vector3() };
  // ---- aiming
  raycaster = new THREE.Raycaster();
  _ndc = new THREE.Vector2(), _aimPt = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _scr = new THREE.Vector3();
  // ---- auto-target: whoever is fighting you first, otherwise the nearest person roughly ahead
  _cf = new THREE.Vector3();
  isThreat = (p) => (p.state === "fight" && p.mad > 0) || (p.cop && p.state === "cop" && law.stars > 0) || (p.state === "mg" && !!p.mgHostile);   // (stage 23: a minigame's enemies)
  canTarget = (p) => p.seat === 0 && p.state !== "down" && p.state !== "getup" && !p.ko;
}
