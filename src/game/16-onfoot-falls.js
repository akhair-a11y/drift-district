// knockdowns, jump out of moving cars, helicopter bail, parachute, fall damage, bike bail-offs
import * as THREE from "three";
import { DEFAULT_BINDS, keyLabel } from "../config.js";
import { ui } from "./ctx.js";
import { scene } from "./00-scene.js";
import { PLAY, nearColliders, sweepPush, worldTick } from "./01-city-layout.js";
import { landHeightAt } from "./02-city-build.js";
import { HELIPADS, attachHeadlights, car, ownCar, set_car, vehicles } from "./04-vehicles.js";
import { player, pushFromVehicles, pushWorld, session, spawnP, vLocalToWorld, vehTop, vehicleTopAt } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { moveYaw } from "./move-yaw.js";
import { rr2 } from "./07-traffic.js";
import { camShake, repairVehicle, set_camShake } from "./10-damage-explosions.js";
import { flash, overlayT } from "./14-law-loop.js";
import { pl, playerHurt } from "./18-combat-core.js";
import { makeChute, paintChute, pickScheme } from "./chute-model.js";
import { CANOPY } from "./handed.js";
import { setPack } from "./chute-pack.js";
import { NEWMAP } from "./map-mode.js";
import { coastPush } from "./world-edge.js";

// state owned by this file
export let myChute, chuteFold;

/* ---------------- player knockdown + bike bail-offs ---------------- */
// stage 14.4: hit by a vehicle, three ways. A fast one (11+ m/s) throws you and you roll along the road; a slower one
// knocks you off your feet (arms flying, then flat on your back); a nudge under 5 m/s just staggers you aside.
export function hitByVehicle(vx, vz, spd) {
  if (session.mode !== "foot" || player.down > 0 || overlayT > 0) return;
  if (spd >= 11) {
    playerHurt((spd - 3) * 2.2, player.pos.x - vx, player.pos.z - vz);
    const u = Math.hypot(vx, vz) || 1;
    startTumble(vx * 0.75, 2.5 + spd * 0.12, vz * 0.75, vx / u, vz / u, null, player.heading);
    player.downDur = 0;
    for (let i = 0; i < 5; i++)
      spawnP(player.pos.x + rr2(-0.4, 0.4), 0.2, player.pos.z + rr2(-0.4, 0.4), rr2(-1.5, 1.5), rr2(0.3, 1), rr2(-1.5, 1.5), rr2(0.12, 0.26), 0.5, 0xb9a184);
  } else if (spd >= 5) knockPlayer(vx, vz, spd);
  else if (spd >= 1.5) staggerPlayer(vx, vz, spd);
}
// a shove: the body takes it (a flinch, a step) without going down
export function staggerPlayer(vx, vz, spd) {
  if ((pl.staggerT || 0) > 0) return;
  pl.staggerT = 0.6;
  pl.react = Math.max(pl.react, 0.36); pl.reactKind = "body"; pl.reactAmp = Math.min(1, 0.45 + spd * 0.12);
  pl.reactSide = Math.random() < 0.5 ? 1 : -1;
  pl.kbx += vx * 0.45; pl.kbz += vz * 0.45;
}
export function knockPlayer(vx, vz, spd, dur = 2.4, hurt) {
  if (session.mode !== "foot" || player.down > 0 || overlayT > 0) return;
  playerHurt(hurt != null ? hurt : Math.max(0, spd - 3) * 2.2, player.pos.x - vx, player.pos.z - vz);
  player.down = dur; player.downDur = dur; player.getup = null; player.climb = null; player.lieSign = 1; player.tumble = null;
  player.dvel.set(vx * 0.6, 2 + spd * 0.1, vz * 0.6);
  if (Math.hypot(vx, vz) > 0.5) player.heading = Math.atan2(-vx, -vz);   // you go over backwards, away from the hit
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
  v.pos.set(pad.x, pad.y || 0, pad.z); v.vel.set(0, 0, 0); v.vy = 0; v.heading = pad.h; v.spool = 0; v.airborne = false;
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
  const B = ui.cfgRef.current.binds || DEFAULT_BINDS;
  flash(`${keyLabel(B.shift)} DIVE · ${keyLabel(B.jump)} PARACHUTE`, "#9fe8ff", 2.6);
}
// parachute canopy (shared look for you and friends): chute-model.js
export { makeChute } from "./chute-model.js";
export function updateAir(dt) {
  const a = player.air;
  a.t += dt;
  const cyaw = moveYaw(player.pos);
  const ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), iz = (keys.f ? 1 : 0) - (keys.b ? 1 : 0);
  let dx = 0, dz = 0;
  if (ix || iz) {
    const c = Math.cos(cyaw), sn = Math.sin(cyaw);
    dx = sn * iz - c * ix; dz = c * iz + sn * ix;
    const L = Math.hypot(dx, dz); dx /= L; dz /= L;
    let dh = Math.atan2(dx, dz) - player.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    player.heading += dh * Math.min(1, (a.chute ? 2.5 * (pl.aimT > 0 ? CANOPY.steer : 1) : 4) * dt);   // one hand on the toggles steers gentler (14.6)
  }
  const above = player.pos.y - landHeightAt(player.pos.x, player.pos.z, player.pos.y);
  // SPACE pulls the cord (it also opens by itself if you leave it late)
  if (a.jump && above > 25) { a.noChute = false; a.jump = false; }
  if (!a.chute && !a.noChute && ((keys.hb && !a.hbPrev) || (above < Math.max(28, 8 - a.vy * 0.75) && a.t > 0.8 && a.vy < -10))) {   // auto-open leaves room to slow from any speed
    a.chute = true; a.openT = 0; a.cs = pickScheme(); paintChute(myChute, a.cs); myChute.visible = true; chuteFold = 0;
  } else if (a.chute && a.openT > 0.4 && keys.hb && !a.hbPrev) {   // cut away: no second canopy, gravity takes over
    a.chute = false; a.noChute = true; a.cut = true; myChute.visible = false; chuteFold = 0;
    flash("PARACHUTE CUT", "#ffb08a", 1.2);
  }
  a.hbPrev = keys.hb;
  // freefall body position: SHIFT dives head-down, SHIFT + forward tracks (a fast forward glide), back flares out to slow down
  const free = !a.chute && !a.jump && a.t >= 0.35 && (!a.noChute || a.cut);   // not on a short drop off a roof (sprinting off one shouldn't flip you head-down)
  const wantDive = free && keys.nitro ? 1 : 0, wantTrack = wantDive && iz > 0 ? 1 : 0, wantFlare = free && !keys.nitro && iz < 0 ? 1 : 0;
  a.dive = (a.dive || 0) + (wantDive - (a.dive || 0)) * Math.min(1, 2.6 * dt);
  a.track = (a.track || 0) + (wantTrack - (a.track || 0)) * Math.min(1, 2 * dt);
  a.flare = (a.flare || 0) + (wantFlare - (a.flare || 0)) * Math.min(1, 3 * dt);
  if (a.chute) {
    a.openT += dt;
    // opening shock: the faster you were falling, the harder the canopy bites
    a.vy += (-4.2 - a.vy) * Math.min(1, (2.8 + Math.max(0, -a.vy - 50) * 0.02) * dt);
    if (a.openT < 0.05 && a.vy < -30) set_camShake(Math.max(camShake, 0.3));
    const fx = Math.sin(player.heading) * 3.5, fz = Math.cos(player.heading) * 3.5;   // the canopy glides forward
    a.vx += (dx * 6 + fx - a.vx) * Math.min(1, 1.4 * dt);
    a.vz += (dz * 6 + fz - a.vz) * Math.min(1, 1.4 * dt);
  } else if (a.jump) {
    a.vy = Math.max(-50, a.vy - 13 * dt);
    if (dx || dz) { a.vx += (dx * 5.5 - a.vx) * Math.min(1, 1.2 * dt); a.vz += (dz * 5.5 - a.vz) * Math.min(1, 1.2 * dt); }
  } else {
    // real freefall: gravity against air drag that depends on how you hold your body.
    // terminal speed: belly ~187 km/h, flared ~144, tracking ~245, head-down ~306
    const vt = mix(mix(52, 40, a.flare), mix(85, 68, a.track), a.dive);
    const k = 9.8 / (vt * vt), sp = Math.hypot(a.vx, a.vy, a.vz), q = (sp / vt) * (sp / vt);
    a.vy += (-9.8 - k * sp * a.vy + a.track * a.dive * 0.4 * 9.8 * q) * dt;   // a track also gives a little lift
    // horizontal: drift toward the keys on your belly; in a track your body flies forward like a wing
    const push = mix(1.8, 2.6, a.dive) * (1 - a.track * a.dive);
    const glide = a.track * a.dive * 0.95 * 9.8 * q;
    a.vx += (dx * push + Math.sin(player.heading) * glide - k * sp * a.vx * (1 + a.flare)) * dt;
    a.vz += (dz * push + Math.cos(player.heading) * glide - k * sp * a.vz * (1 + a.flare)) * dt;
    // the wind: streaks rushing past once you're really moving
    if (sp > 40 && Math.random() < dt * (sp - 30) * 0.5) {
      const ux = a.vx / sp, uy = a.vy / sp, uz = a.vz / sp, d = rr2(7, 14);
      spawnP(player.pos.x + ux * d + rr2(-2.2, 2.2), player.pos.y + 0.9 + uy * d + rr2(-2.2, 2.2), player.pos.z + uz * d + rr2(-2.2, 2.2), 0, 0, 0, rr2(0.05, 0.09), 0.35, 0xe8f2ff, 0.5);
    }
  }
  const ax0 = player.pos.x, az0 = player.pos.z, ay0 = player.pos.y;
  player.pos.x += a.vx * dt; player.pos.z += a.vz * dt; player.pos.y += a.vy * dt;
  // QA walls: met along the path (a fast dive covers metres in a frame), twice for corners; a block you were still
  // above at the start of the frame is something to land on (below), not a wall to be pushed sideways off (that sent
  // you into the next building)
  const yW = Math.max(player.pos.y, ay0) + Math.max(0, airLow(player.tilt) - 0.3);   // (a tipped body lands a little lower: see low below)
  for (let pass = 0; pass < 2; pass++)
    for (const c of nearColliders(player.pos.x, player.pos.z, 1 + Math.hypot(a.vx, a.vz) * dt)) if (c.h > yW + 0.3 && !(c.y0 > player.pos.y + 1.7)) sweepPush(player.pos, null, c, 0.35, 0, ax0, az0);
  // where the next step on foot (pushWorld) sweeps from: a landing slide can carry metres on the first frame
  player._wpx = player.pos.x; player._wpz = player.pos.z; player._wpy = player.pos.y; player._wpk = worldTick;
  if (a.jump) pushFromVehicles(player);
  player.pos.x = THREE.MathUtils.clamp(player.pos.x, PLAY.x0, PLAY.x1);
  player.pos.z = THREE.MathUtils.clamp(player.pos.z, PLAY.z0, PLAY.z1);
  if (NEWMAP) { const h = coastPush(player.pos.x, player.pos.z, 0.4); if (h) { player.pos.x += h.nx * h.pen; player.pos.z += h.nz * h.pen; } }   // stage 27: the coast is the edge
  player.vel.set(a.vx, 0, a.vz);
  player.animSpeed = 0;
  // body pitch: 0 upright, ~1.35 flat on your belly, ~1.85 tracking (head low), ~2.85 head-down
  // stage 14.8: aiming in a jump or a drop keeps you upright (a quick straighten if you'd started to tip)
  const tiltT = a.chute || a.t < 0.35 || a.jump || a.aim ? 0 : mix(mix(1.35, 1.2, a.flare), mix(2.85, 1.85, a.track), a.dive);
  player.tilt += (tiltT - player.tilt) * Math.min(1, (a.aim ? 12 : 4) * dt);   // the body turns about the hips (poseAir)
  if (a.aim && Math.abs(player.tilt) < 0.03) player.tilt = 0;
  // the lowest point of the body below the point you're tracked at, so a dive meets the ground head first
  const low = airLow(player.tilt);
  // (ground looked up from where this frame's fall started, so a fast fall can't pass through a thin floor such as a garage deck)
  const g = Math.max(landHeightAt(player.pos.x, player.pos.z, player.pos.y - Math.min(0, a.vy) * dt), a.vy <= 0 ? vehicleTopAt(player.pos.x, player.pos.z, player.pos.y) : -1e9);
  if (player.pos.y + low <= g) {
    const impact = -a.vy, hs = Math.hypot(a.vx, a.vz);
    player.pos.y = g; player.air = null; player.tilt = 0;
    if (a.course) { const hs = Math.hypot(player.vel.x, player.vel.z); if (hs > 2.5) player.vel.multiplyScalar(2.5 / hs); }   // obstacle course: you stick the landing
    if (a.chute) chuteFold = 0.001;
    if (impact > 11) {   // the higher (and faster) the drop the harder you land: ~80 m+ from a standstill is fatal
      const hurt = Math.pow(impact - 10, 1.3) * 1.9;
      if (hs > 4) {        // moving across the ground too: you hit and roll
        playerHurt(hurt, player.pos.x - a.vx, player.pos.z - a.vz);
        startTumble(a.vx * 0.8, Math.min(4, impact * 0.08), a.vz * 0.8, Math.cos(player.heading), -Math.sin(player.heading), null, player.heading, true);
      } else {             // straight down: the legs fold and you crumple forward onto your front
        knockPlayer(a.vx, a.vz, impact * 1.05, 2.2, hurt);
        player.lieSign = -1; player.dvel.set(a.vx * 0.3, 0, a.vz * 0.3);
      }
    }
  }
}
const mix = (a, b, k) => a + (b - a) * k;
// freefall poses turn the body about the hips (0.94 m up the rig); how far below the tracked point its lowest part hangs
export function airLow(tilt) {
  if (!tilt) return 0;
  const c = Math.cos(tilt);
  return 0.94 + Math.min(-0.94 * c, 0.84 * c) - 0.15 * Math.abs(Math.sin(tilt));
}
// limbs for a freefall body: belly (arms and legs spread), flare (wider), track (arms swept back), head-down (arms tight)
export function airLimbs(r, dive, track, flare) {
  const setA = (arm, fore, x, z, e) => { arm.rotation.set(x, 0, z); fore.rotation.set(e, 0, 0); };
  const belX = mix(-0.35, -0.7, flare), belZ = mix(1.3, 1.55, flare), belE = mix(-0.5, -0.3, flare);
  const dvX = mix(0.15, 0.35, track), dvZ = mix(0.12, 0.42, track);
  const ax = mix(belX, dvX, dive), az = mix(belZ, dvZ, dive), ae = mix(belE, -0.05, dive);
  setA(r.armL, r.foreL, ax, -az, ae); setA(r.armR, r.foreR, ax, az, ae);
  r.legL.rotation.x = mix(mix(0.3, 0.55, flare), 0.02, dive); r.legR.rotation.x = mix(mix(0.3, 0.55, flare), -0.02, dive);
  if (r.shinL) { const kb = mix(mix(0.85, 0.6, flare), 0.08, dive); r.shinL.rotation.x = kb; r.shinR.rotation.x = kb * 0.9; }   // belly to earth: knees bent, legs straight in a dive
  r.headG.rotation.x = mix(-0.25, -0.75, dive);   // looking where you're going
}
// turn a rig about its hips instead of its feet (for the freefall tilt)
export function hipPivot(r, tilt, heading) {
  const s = Math.sin(tilt), c = Math.cos(tilt);
  r.g.position.x -= 0.94 * s * Math.sin(heading);
  r.g.position.y += 0.94 * (1 - c);
  r.g.position.z -= 0.94 * s * Math.cos(heading);
}
export function poseAir(ch) {
  const r = ch.rig, a = player.air;
  const setA = (arm, fore, x, z, e) => { arm.rotation.set(x, 0, z); fore.rotation.set(e, 0, 0); };
  if (a.jump) {   // a hop: knees up, arms out for balance
    setA(r.armL, r.foreL, -0.9, -0.35, -0.6); setA(r.armR, r.foreR, -0.9, 0.35, -0.6);
    r.legL.rotation.x = -0.75; r.legR.rotation.x = 0.35;
    if (r.shinL) { r.shinL.rotation.x = 1.05; r.shinR.rotation.x = 0.55; }
  } else if (a.chute) {   // hands up on the toggles, legs hanging
    setA(r.armL, r.foreL, -2.6, -0.35, -0.7); setA(r.armR, r.foreR, -2.6, 0.35, -0.7);
    r.legL.rotation.x = 0.12; r.legR.rotation.x = -0.05;
    if (r.shinL) { r.shinL.rotation.x = 0.22; r.shinR.rotation.x = 0.12; }
  } else airLimbs(r, a.dive || 0, a.track || 0, a.flare || 0);
  if (player.tilt && !a.jump) {   // undo the generic lift and turn about the hips
    r.g.position.copy(player.pos);
    r.g.rotation.set(player.tilt, player.heading, 0, "YXZ");
    hipPivot(r, player.tilt, player.heading);
  }
}
// stage 14.6: the pack on your back: 1 packed (a parachute ready), 2 empty (canopy out, cut away, or folding after you
// land), 0 none. player.chutePack = true keeps a packed one on you on the ground (for modes that hand parachutes out).
export function chutePackState() {
  const a = player.air;
  if (session.mode !== "foot") return 0;
  if (a) return a.chute || a.cut ? 2 : !a.noChute ? 1 : player.chutePack ? 1 : 0;
  return chuteFold > 0 ? 2 : player.chutePack ? 1 : 0;
}
export function updateChute(dt) {
  setPack(player.rig, chutePackState(), dt);
  if (player.air && player.air.chute) {
    // the wing fills from the middle out: it snaps long first, then spreads to its full span
    const k = Math.min(1, player.air.openT / 0.5), ks = Math.min(1, player.air.openT / 0.8);
    myChute.scale.set(0.25 + 0.75 * ks * ks * (3 - 2 * ks), 0.45 + 0.55 * k, 0.5 + 0.5 * k);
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
  // you leave with most of the car's momentum plus a shove away from the door, dive, hit the road and roll
  const c = Math.cos(v.heading), s = Math.sin(v.heading), ox = c * side, oz = -s * side;
  if (v.isBoat) {
    // Clear the gunwale, carry the boat's velocity into a ballistic jump.
    // swimStep catches the descent and transfers momentum into the splash.
    player.pos.y = v.pos.y + 0.95;
    player.heading = v.heading;
    player.air = { vx: v.vel.x + ox * 3.4, vz: v.vel.z + oz * 3.4, vy: 3.6,
      jump: true, noChute: true, chute: false, t: 0, hbPrev: true, openT: 0 };
    return;
  }
  const vx = v.vel.x * TUMBLE.carry + ox * TUMBLE.shove, vz = v.vel.z * TUMBLE.carry + oz * TUMBLE.shove;   // was 0.92 / 2.4
  playerHurt(Math.max(0, sp - 7) * 1.25, player.pos.x - vx, player.pos.z - vz);
  player.heading = v.heading;
  startTumble(vx, 1.5 + Math.min(1.5, sp * 0.03), vz, ox, oz, v, v.heading);
  for (let i = 0; i < 6; i++)
    spawnP(player.pos.x + rr2(-0.4, 0.4), 0.15, player.pos.z + rr2(-0.4, 0.4), vx * 0.2 + rr2(-1, 1), rr2(0.2, 0.9), vz * 0.2 + rr2(-1, 1), rr2(0.14, 0.26), 0.6, 0xb9a184);
  set_camShake(Math.max(camShake, 0.25));
}
/* ---------------- the bail-out tumble ----------------
   You leave the car with its speed, dive, hit the road shoulder first and log-roll along it:
   your body lies across the direction you're travelling and turns about its own long axis, the
   way a real person rolls when they come off something fast. Each slam and wall hit costs speed
   (and health if it's hard), the road's friction slows you, and you come to rest flat on your back
   or your front, then get up. player.pos is the point under your feet the whole time. */
const ROLL_R = 0.24;                      // rolling radius of a body curled up on its side
// R22 (Sir): "reduce the amount of ragdoll a bit" for car bails and axe hits alike: less of the car's speed carried,
// the road grabs a bit harder, a slower spin cap, less flailing, so you stop rolling and get up sooner
export const TUMBLE = { carry: 0.84, shove: 2.1, rollFric: 6.3, sideFric: 10.5, spinMax: 11.5, flail: 0.65, rest: 1.35, maxT: 7 };
const BODY_PTS = [0, 0.9, 1.65];          // feet, middle, head along the body (for walls and cars)
const _tq = new THREE.Quaternion(), _tq2 = new THREE.Quaternion(), _te = new THREE.Euler(), _tv = new THREE.Vector3(), _tp = { pos: new THREE.Vector3() };
// a body lying across its direction of travel (yaw), rolled by phi about its own long axis
export function tumbleQuat(out, phi, yaw, sgn) { return out.setFromEuler(_te.set(phi, yaw, -sgn * Math.PI / 2, "YXZ")); }
// how high the body's long axis sits off the ground: on a shoulder it's higher than flat on the back
export function tumbleLift(phi) { return 0.13 * Math.abs(Math.sin(phi)) + 0.25 * Math.abs(Math.cos(phi)); }
// ox, oz: the way you were thrown (your head ends up on that side, away from the car); from: the car you left
export function startTumble(vx, vy, vz, ox, oz, from, h0, landed) {
  const yaw = Math.atan2(vx, vz);
  const sgn = Math.cos(yaw) * ox - Math.sin(yaw) * oz >= 0 ? 1 : -1;
  player.climb = null;
  player.tumble = { phi: 0, w: 2.5, yaw, sgn, t: landed ? 0.3 : 0, ground: false, settle: 0, from, h0: h0 ?? player.heading, slams: 0 };
  player.down = 99;                       // the tumble decides when it's over
  player.lieSign = 1;
  player.tilt = -Math.PI / 2;             // reads as "down" to everyone else (police, fists, friends online)
  player.dvel.set(vx, vy, vz);
  player.vel.set(0, 0, 0); player.animSpeed = 0; pl.onObj = null;
}
// keep a point of the body out of walls and parked cars; returns how far it had to move
function pushPoint(x, y, z, T) {
  _tp.pos.set(x, y, z);
  pushWorld(_tp, 0.26);
  for (const v of vehicles) {
    if (v === T.from && T.t < 0.6) continue;   // the car you just left is still pulling away
    if (!v.group.visible || v.isHeli && v.pos.y > y + 1) continue;
    const dx = _tp.pos.x - v.pos.x, dz = _tp.pos.z - v.pos.z;
    if (Math.abs(dx) > 7 || Math.abs(dz) > 7 || Math.abs(v.pos.y - y) > 1.6 || y > v.pos.y + vehTop(v) - 0.45) continue;
    const c = Math.cos(v.heading), s = Math.sin(v.heading);
    let lx = dx * c - dz * s, lz = dx * s + dz * c;
    const HX = v.halfW + 0.25, HZ = v.halfL + 0.25;
    if (Math.abs(lx) < HX && Math.abs(lz) < HZ) {
      if (HX - Math.abs(lx) < HZ - Math.abs(lz)) lx = Math.sign(lx || 1) * HX; else lz = Math.sign(lz || 1) * HZ;
      _tp.pos.x = v.pos.x + lx * c + lz * s; _tp.pos.z = v.pos.z - lx * s + lz * c;
    }
  }
  return _tv.set(_tp.pos.x - x, 0, _tp.pos.z - z);
}
const angDiff = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
export function updateTumble(dt) {
  const T = player.tumble, v = player.dvel, P = player.pos;
  T.t += dt;
  v.y -= 22 * dt;
  P.addScaledVector(v, dt);
  const fx = Math.sin(T.yaw), fz = Math.cos(T.yaw), ax = Math.cos(T.yaw) * T.sgn, az = -Math.sin(T.yaw) * T.sgn;
  // walls, poles and parked cars: test the feet, middle and head of the lying body
  let px = 0, pz = 0;
  for (const s of BODY_PTS) {
    const d = pushPoint(P.x + ax * s, P.y, P.z + az * s, T);
    if (Math.abs(d.x) + Math.abs(d.z) > Math.abs(px) + Math.abs(pz)) { px = d.x; pz = d.z; }
  }
  if (px || pz) {
    P.x += px; P.z += pz;
    const n = Math.hypot(px, pz), nx = px / n, nz = pz / n, vn = v.x * nx + v.z * nz;
    if (vn < 0) {                         // slammed into it: the speed into the wall is gone, a little bounces back
      v.x -= nx * vn * 1.25; v.z -= nz * vn * 1.25;
      T.w *= 0.4;
      if (-vn > 6) {
        playerHurt((-vn - 6) * 2.2, P.x - nx, P.z - nz);
        set_camShake(Math.max(camShake, Math.min(0.6, -vn * 0.04)));
        for (let i = 0; i < 5; i++) spawnP(P.x + ax * 0.9, P.y + 0.4, P.z + az * 0.9, nx * rr2(0.5, 2), rr2(0.3, 1.2), nz * rr2(0.5, 2), rr2(0.1, 0.2), 0.5, 0xb9a184);
      }
    }
  }
  const g = Math.max(0, landHeightAt(P.x, P.z, P.y), v.y <= 0 ? vehicleTopAt(P.x + ax * 0.9, P.z + az * 0.9, P.y) : 0);
  let sp = Math.hypot(v.x, v.z);
  if (P.y <= g) {
    P.y = g;
    if (v.y < -2.5) {                     // a slam: bounce a little, lose speed, kick up dust
      const imp = -v.y;
      v.y = imp * (T.slams ? 0.25 : 0.35);
      v.x *= 0.86; v.z *= 0.86;
      T.slams++;
      if (imp > 9) playerHurt((imp - 9) * 2, P.x, P.z);
      set_camShake(Math.max(camShake, Math.min(0.45, 0.08 + sp * 0.012)));
      for (let i = 0; i < 5; i++)
        spawnP(P.x + ax * 0.9 + rr2(-0.5, 0.5), g + 0.12, P.z + az * 0.9 + rr2(-0.5, 0.5), v.x * 0.15 + rr2(-1, 1), rr2(0.3, 1), v.z * 0.15 + rr2(-1, 1), rr2(0.14, 0.28), 0.7, 0xb9a184);
    } else v.y = 0;
    T.ground = true;
    // the road: rolling along your line costs less than skidding sideways along your body
    const vf = v.x * fx + v.z * fz, vs = v.x * ax + v.z * az;
    const kf = Math.max(0, Math.abs(vf) - (TUMBLE.rollFric + Math.abs(vf) * 0.1) * dt) * Math.sign(vf);   // was 5
    const ks = Math.max(0, Math.abs(vs) - TUMBLE.sideFric * dt) * Math.sign(vs);                         // was 9
    v.x = fx * kf + ax * ks; v.z = fz * kf + az * ks;
    sp = Math.hypot(v.x, v.z);
    const wT = THREE.MathUtils.clamp(kf / ROLL_R, -TUMBLE.spinMax, TUMBLE.spinMax);   // was 14
    T.w += (wT - T.w) * Math.min(1, 12 * dt);
    // dust trail while you're still moving fast
    if (sp > 4 && Math.random() < dt * sp * 0.6)
      spawnP(P.x + ax * rr2(0, 1.6), g + 0.1, P.z + az * rr2(0, 1.6), rr2(-0.6, 0.6), rr2(0.2, 0.6), rr2(-0.6, 0.6), rr2(0.12, 0.22), 0.6, 0xb9a184);
  } else {
    T.w *= Math.exp(-0.3 * dt);             // spinning through the air
    if (!T.ground) T.w += (Math.hypot(v.x, v.z) / ROLL_R * 0.35 - T.w) * Math.min(1, 2 * dt);
  }
  // nearly stopped: flop onto your back or your front, whichever is closer
  if (T.ground && sp < 1.3 && T.t > 0.45) {
    const up = angDiff(T.phi + Math.PI / 2), dn = angDiff(T.phi - Math.PI / 2);
    const err = Math.abs(up) < Math.abs(dn) ? -up : -dn;
    T.settle = Math.min(1, T.settle + dt * 2.5);
    T.w = THREE.MathUtils.clamp(err * 7, -6, 6);
    if ((Math.abs(err) < 0.04 && sp < 0.6) || T.t > TUMBLE.maxT) endTumble(Math.abs(up) < Math.abs(dn));
  } else if (T.t > TUMBLE.maxT) endTumble(Math.abs(angDiff(T.phi + Math.PI / 2)) < Math.PI / 2);
  if (player.tumble) T.phi += T.w * dt;
}
// hand over to the ordinary lying-down state (then you get up as from any knockdown)
function endTumble(faceUp) {
  const T = player.tumble, ax = Math.cos(T.yaw) * T.sgn, az = -Math.sin(T.yaw) * T.sgn;   // head direction
  player.lieSign = faceUp ? 1 : -1;
  player.tilt = faceUp ? -Math.PI / 2 : Math.PI / 2;
  player.heading = faceUp ? Math.atan2(-ax, -az) : Math.atan2(ax, az);
  player.down = TUMBLE.rest;              // lie still a moment, then get up (1.35: shorter breaks the get-up blend)
  player.downDur = 0; player.getup = null;
  player.dvel.set(0, 0, 0);
  player.tumble = null;
}
// the body during the tumble: a dive out of the door, then arms wrapped round the head while rolling
export function poseTumble(ch) {
  const T = player.tumble, r = ch.rig;
  const dive = Math.min(1, T.t / 0.3), e = dive * dive * (3 - 2 * dive);
  tumbleQuat(_tq, T.phi, T.yaw, T.sgn);
  _tq2.setFromEuler(_te.set(0, T.h0, 0, "YXZ"));
  r.g.quaternion.copy(_tq2).slerp(_tq, e);
  r.g.position.set(player.pos.x, player.pos.y + tumbleLift(T.phi) * e, player.pos.z);
  const roll = T.ground ? 1 : Math.min(1, T.t / 0.55), sk = T.settle, fl = Math.sin(T.phi * 1.3) * Math.min(1, Math.abs(T.w) / 10) * TUMBLE.flail;   // less flailing (R22)
  const mix = (a, b, k) => a + (b - a) * k;
  // diving (arms out ahead) -> rolling (forearms wrapped round the head, knees up) -> sprawled flat
  const armX = mix(mix(-2.7, -2.15, roll), -2.4, sk), armZ = mix(0.35, 0.55, roll) * (1 - sk);
  const foreX = mix(mix(-0.3, -1.9, roll), -0.52, sk);
  r.armL.rotation.set(armX + fl * 0.15, 0, -armZ); r.armR.rotation.set(armX - fl * 0.15, 0, armZ);
  r.foreL.rotation.set(foreX, 0, 0); r.foreR.rotation.set(foreX, 0, 0);
  r.legL.rotation.x = mix(mix(0.25, -0.75 + fl * 0.3, roll), -0.12, sk);
  r.legR.rotation.x = mix(mix(-0.1, -0.55 - fl * 0.3, roll), 0.08, sk);
  if (r.shinL) { r.shinL.rotation.x = mix(mix(0.2, 1.25, roll), 0.12, sk); r.shinR.rotation.x = mix(mix(0.1, 1.05, roll), 0.06, sk); }   // knees tucked through the roll
  r.hips.rotation.x = mix(0.25 * roll, 0, sk); r.hips.position.y = 0.94;
  r.headG.rotation.x = mix(0.45 * roll, 0, sk);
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
  const sp = v.vel.length();
  if (sp > 5) {   // thrown off at speed: hit the road and roll like a bail from a car
    playerHurt(Math.max(0, sp - 3) * 2.2, player.pos.x - v.vel.x, player.pos.z - v.vel.z);
    const c = Math.cos(v.heading), s = Math.sin(v.heading);
    startTumble(v.vel.x * 0.9, 2 + sp * 0.05, v.vel.z * 0.9, c, -s, v, v.heading);
  } else knockPlayer(v.vel.x * 1.2, v.vel.z * 1.2, sp);
  v.vel.multiplyScalar(0.6);
  flash("BAILED!", "#ffb08a", 1.2);
}

export function init() {
  myChute = makeChute(0);
  chuteFold = 0;
}
