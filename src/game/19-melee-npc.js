import { actCur } from "./activity.js";
// melee combos, NPC brawlers, NPC gunfire, cops on foot
import * as THREE from "three";
import { copFireRemote } from "./cop-targets.js";
import { ui } from "./ctx.js";
import { net, remoteTargets, scene } from "./00-scene.js";
import { N, zoneOf } from "./01-city-layout.js";
import { NEWMAP } from "./map-mode.js";
import { car } from "./04-vehicles.js";
import { player, session, spawnP, vLocalToWorld } from "./05-player.js";
import { SPAWN, keys } from "./06-skids-input.js";
import { rr2 } from "./07-traffic.js";
import { ATK, COMBO, GUARD_L, GUARD_R, cornerPos, knockPed, peds, rejoinWalk, scarePed, sidewalkSpot, turnToward } from "./08-peds.js";
import { exaggerate, hitFeel, newSway, power, swayHit, swayKick } from "./melee-feel.js";
import { _rkT, camShake, damageVehicle, fireRocket, set_camShake, simNow } from "./10-damage-explosions.js";
import { crime, hasLOS } from "./11-wanted.js";
import { overlayT } from "./14-law-loop.js";
import { knockPlayer } from "./16-onfoot-falls.js";
import { WEAPONS, WI, _aimPt, _d, _o, addTracer, aimPoint, applyHit, buildWeapon, bulletHole, canTarget, curW, ejectCasing, findAuto, godOn, gunGroup, gunModels, hw, lastBrawlAtk, mouse, muzzleFlash, pl, playerHurt, provoke, rayHit, set_hitStop, set_lastBrawlAtk, shotsHeard } from "./18-combat-core.js";
import { netDirect } from "./23-online.js";
import { clampRideAt, riding } from "./25-passengers.js";
import { sfxDryFire, sfxImpact, sfxPunch } from "./37-audio.js";
import { STANCE, stanceAimY, stanceDrop } from "./stance.js";
import { AIR, ONE_HAND, airHop, skydive } from "./handed.js";
import { DB, clampDriver, driveGunUp, leanKick, yawIn } from "./driveby.js";
import { groundDecal } from "./ground-order.js";
import { shootGlass } from "./glass-break.js";
import { AXE, AXE_ATK, AXE_COOL, axeSound, axeWarm } from "./axe.js";
import { passiveBlocks } from "./passive-pvp.js";

// state owned by this file
export let pickups;

/* ---- melee: auto-targeted combos (jab, cross, hook, uppercut) or bat swings.
   You turn to and step into the nearest opponent; RMB blocks, SPACE dodges. */
export function startMelee(type = "punch") {
  const w = curW();
  let kind;
  if (w.id === "bat") kind = "bat";
  else if (w.id === "axe") { kind = "axe"; axeWarm(); }   // R22: the battle axe (axe.js)
  else if (type === "heavy") kind = "heavy";
  else if (type === "kick") kind = pl.kickT > 0 && pl.lastKick === "kick" ? "round" : "kick";   // a second kick in time: the roundhouse
  else kind = COMBO[pl.comboT > 0 ? pl.combo % COMBO.length : 0];
  if (kind === "kick" || kind === "round") pl.lastKick = kind;
  else pl.combo = pl.comboT > 0 ? pl.combo + 1 : 1;
  let target = ui.cfgRef.current.autoAim ? findAuto(4.5, true) : null;
  // P1: mid-combo you go after the one you just hit (big hits knock them back out of reach)
  const lh = pl.lastHit;
  if (!target && lh && (pl.comboT > 0 || pl.kickT > 0) && simNow - lh.t < 1.2 && (canTarget(lh.ped) || lh.ped.state === "getup") && Math.hypot(lh.ped.pos.x - player.pos.x, lh.ped.pos.z - player.pos.z) < 3) target = { pos: lh.ped.pos, ped: lh.ped };
  pl.atk = { kind, t: 0, done: false, target, id: ++pl.atkId };
  pl.queued = false; pl.guardT = 5; pl.block = false;
}
// stage 14.2: impact puff where a strong hit lands
function impactPuff(p, dx, dz, big) {
  const x = p.pos.x - dx * 0.25, z = p.pos.z - dz * 0.25, y = (p.pos.y || 0) + (big ? 1.25 : 1.4);
  for (let i = 0; i < (big ? 7 : 4); i++)
    spawnP(x + rr2(-0.1, 0.1), y + rr2(-0.15, 0.15), z + rr2(-0.1, 0.1), -dx * rr2(0.5, 2) + rr2(-1, 1), rr2(0.2, 1.4), -dz * rr2(0.5, 2) + rr2(-1, 1), rr2(0.05, 0.11), 0.28, 0xf1e6d2, 0.55);
}
export function meleeHit(p, a, dx, dz) {
  if (p.mg?.canDamage && !p.mg.canDamage(p)) return;
  if (p.remote && p.pvp && p.peer && passiveBlocks(p.peer.id)) return;   // 40.2: passive (passive.js)
  if (p.pos) sfxPunch(p.pos.x, (p.pos.y || 0) + 1.2, p.pos.z, a.dmg >= 20, !!a.wide);
  if (a.axe && p.pos) axeSound("hit", Math.hypot(p.pos.x - player.pos.x, p.pos.z - player.pos.z));
  if (godOn()) a = { ...a, dmg: a.dmg * 2 };
  if (p.remote && p.pvp) {
    netDirect(p.peer.id, { k: "pvp", d: a.dmg, dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100, kb: a.kb, kn: a.knock, r: a.react, ...(a.axe ? { rg: 1 } : null) });   // rg: R22 axe, they tumble
    pl.hitMark = 0.15; set_hitStop(a.heavy || a.knock > 0.4 ? 0.1 : 0.06); set_camShake(Math.max(camShake, 0.05 + (a.heavy ? 0.05 : 0)));
    // P1: show the hit on their body straight away; their next update is matched to this so it doesn't rock twice
    const pe = p.peer; swayHit(pe.sw ||= newSway(), a.react, a.side ? -1 : 1, a.heavy ? 1.4 : 1);
    pe.predN = (pe.predN | 0) + 1; pe.predT = performance.now();
    return;
  }
  if (p.remote) {
    netDirect(p.peer.id, { k: "cophit", i: p.idx, d: a.dmg, dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100, kb: a.kb, kn: a.knock, r: a.react });
    pl.hitMark = 0.15; set_hitStop(0.05); set_camShake(Math.max(camShake, 0.05));
    if (!p.noCrime) crime("ramcop", true);   // (a shared guard isn't an officer: guards-net.js)
    return;
  }
  // facing you with a high guard: the punch lands on the gloves
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  let blocked = p.fs === "block" && -(dx * fx + dz * fz) > 0.4;
  pl.hitMark = 0.15;
  if (blocked && a.breaks) {   // a heavy punch or a roundhouse smashes through the guard
    blocked = false; a = a.axe ? { ...a, dmg: a.dmg * 0.6 } : { ...a, dmg: a.dmg * 0.45, knock: 0 };   // the axe still sends them flying
    setFs(p, "stagger", 0.75); p.guardBroke = simNow;
  }
  if (blocked) {
    p.kbx = dx * 0.9; p.kbz = dz * 0.9;
    set_hitStop(0.03); set_camShake(Math.max(camShake, 0.03));
    p.fsT = Math.max(p.fsT, 0.15);
    return;
  }
  // P1: a punch combo builds: each landed punch in a run hits a little harder (the uppercut finisher most)
  if (!a.kick && !a.heavy && !a.wide && pl.combo > 1) a = { ...a, dmg: a.dmg * (1 + 0.08 * Math.min(4, pl.combo - 1)) };
  p.hp -= a.dmg;
  // no stun-lock: after a run of hits in quick succession they shake it off for a moment (still take damage)
  if (simNow - (p.chainT0 ?? -9) > 2.2) { p.chainN = 0; p.chainT0 = simNow; }
  p.chainN = (p.chainN || 0) + 1;
  const tough = (p.poiseT || 0) > simNow;
  if (!tough && p.chainN >= 4) { p.poiseT = simNow + 1.3; p.chainN = 0; }
  p.react = tough ? 0.18 : 0.42; p.reactKind = a.react; p.reactSide = a.side ? -1 : 1;
  p.reactAmp = tough ? 0.45 : a.heavy ? 1.45 : a.dmg < 14 ? 0.75 : 1;   // a jab nods the head, a heavy blow rocks the body
  p.kbx = dx * a.kb * (tough ? 0.3 : 1); p.kbz = dz * a.kb * (tough ? 0.3 : 1);
  p.flinch = 0;
  swayHit(p.sw ||= newSway(), a.react, a.side ? -1 : 1, p.reactAmp * (a.heavy ? 1.25 : 1));   // P1: the whole body rocks and wobbles back
  swayKick(pl.sw ||= newSway(), 0.9 * (a.pw || power(a)), 0, 0, 0, 0);                        // your weight goes through the hit
  if (a.dmg > 15) spawnP(p.pos.x, 1.55, p.pos.z, dx * 1.5, rr2(0.3, 1), dz * 1.5, 0.06, 0.3, 0x7a1414);
  if (a.heavy || a.kick) impactPuff(p, dx, dz, !!a.heavy);
  // P1: a longer freeze on the big shots, longest on a knockout
  set_hitStop(0.06 + (a.knock > 0.3 ? 0.04 : 0) + (a.heavy ? 0.05 : 0) + (p.hp <= 0 ? 0.08 : 0));
  set_camShake(Math.max(camShake, 0.04 + a.kb * 0.01 + (a.heavy ? 0.06 : 0) + (p.hp <= 0 ? 0.06 : 0)));
  if (p.hp <= 0) {
    knockPed(p, dx * (6 + a.kb), dz * (6 + a.kb), 14); p.ko = true; p.koT = 0;   // laid out: flies back and goes limp
    p.spinV = rr2(-3, 3) * (a.pw || 1);
    crime(p.cop ? "copkill" : "hitped");
    return;
  }
  crime(p.cop ? "ramcop" : "hitped");
  if (a.axe) {   // R22: the axe always floors them and shoves them a few metres (axe.js AXE.shove)
    knockPed(p, dx * AXE.shove * 1.5, dz * AXE.shove * 1.5, 9); p.chainN = 0;
    p.spinV = rr2(-2.5, 2.5);
  }
  else if (!tough && Math.random() < a.knock) {   // floored (launched back on a big shot), gets back up
    knockPed(p, dx * a.kb * 1.5, dz * a.kb * 1.5, 7 + a.kb * 0.6); p.chainN = 0;
    p.spinV = rr2(-2.5, 2.5) * (a.pw || 1);
  }
  else {
    // interrupts their swing: a light hit briefly, a heavy one longer; once they've shaken it off they keep swinging
    if (p.state === "fight" && !p.armed && !tough && p.fs !== "stagger") setFs(p, "stagger", a.heavy ? 0.7 : a.dmg < 14 ? 0.3 : 0.45);
    else if (tough && p.state === "fight" && !p.armed && p.fs === "stagger") setFs(p, "circle", 0.05);
    provoke(p);
  }
}
export function resolveMelee(a) {
  const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
  const minCos = a.wide ? -0.15 : a.arc ?? 0.45;
  let victim = null, bd = 1e9;
  const tryP = (p) => {
    if (!canTarget(p) && !(p.state === "getup")) return;
    const dx = p.pos.x - player.pos.x, dz = p.pos.z - player.pos.z, d = Math.hypot(dx, dz);
    // fist (or foot) has to actually reach them: centre to centre, a body's width each side, no long-range punches
    if (d > a.reach + 0.12 || (dx * fx + dz * fz) / (d || 1) < minCos || Math.abs((p.pos.y || 0) - player.pos.y) > 1.1) return;
    if (d < bd) { bd = d; victim = p; }
  };
  if (pl.atk.target) tryP(pl.atk.target.ped);
  if (!victim) for (const p of peds) tryP(p);
  if (!victim) for (const p of remoteTargets) tryP(p);
  if (!victim) {   // P1: a big swing at nothing carries you through: a stumble forward and a moment to recover
    if (a.heavy || a.wide || a.kind === "upper" || a.kind === "round") {
      const pw = a.pw || power(a);
      pl.kbx += fx * 2.2 * pw; pl.kbz += fz * 2.2 * pw;
      swayKick(pl.sw ||= newSway(), 2.4 * pw, (a.side ? -1 : 1) * 1.6 * pw, 0, 1.2 * pw, 0);
      pl.whiff = 0.14;
    }
    return;
  }
  const dx = victim.pos.x - player.pos.x, dz = victim.pos.z - player.pos.z, d = Math.hypot(dx, dz) || 1;
  pl.lastHit = { ped: victim, t: simNow };
  meleeHit(victim, a, dx / d, dz / d);
  if (a.wide) for (const p of peds) {   // a bat swing can clip a second person
    if (p === victim || !canTarget(p)) continue;
    const ex = p.pos.x - player.pos.x, ez = p.pos.z - player.pos.z, e = Math.hypot(ex, ez);
    if (e < a.reach && (ex * fx + ez * fz) / (e || 1) > 0.1) { meleeHit(p, { ...a, dmg: a.dmg * 0.6, knock: 0.2 }, ex / e, ez / e); break; }
  }
}
export function updateMelee(dt, canAct) {
  const fists = curW().id === "fists";
  // fists: LMB punches (jab, cross, hook, uppercut), RMB + LMB a heavy punch out of the guard, F (or the middle button) kicks
  const punch = canAct && (mouse.l || (!fists && keys.atk)), kick = canAct && fists && (keys.atk || mouse.m);
  const punchEdge = punch && !pl.punchWas, kickEdge = kick && !pl.kickWas;
  pl.punchWas = punch; pl.kickWas = kick;
  pl.kickT = (pl.kickT || 0) - dt;
  pl.block = canAct && mouse.r && !pl.atk;
  if (pl.block) pl.guardT = 3;
  if (!pl.atk) {
    if (pl.cool > 0) return;
    if (fists && punchEdge && mouse.r) startMelee("heavy");
    else if (kickEdge) startMelee("kick");
    else if (punch && !mouse.r && (punchEdge || pl.cool <= -0.2)) startMelee();   // held: keeps punching, a beat slower than tapping
    else if (punch && !mouse.r) return;
    return;
  }
  const at = pl.atk, a = ATK[at.kind];
  at.t += dt;
  // track the target: turn to face, step in during the wind-up
  const tp = at.target && canTarget(at.target.ped) ? at.target.ped : null;
  if (tp && at.t < a.at) {
    const dx = tp.pos.x - player.pos.x, dz = tp.pos.z - player.pos.z, d = Math.hypot(dx, dz);
    let dh = Math.atan2(dx, dz) - player.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    player.heading += dh * Math.min(1, 18 * dt);
    const want = d - (a.reach - 0.3);
    if (want > 0 && d < 4.6) {
      const step = Math.min(want, (a.heavy ? 7.5 : 6.5) * dt);
      player.pos.x += (dx / d) * step; player.pos.z += (dz / d) * step;
    }
  }
  if (at.kind === "axe" && !at.whoosh && at.t >= a.at - 0.22) { at.whoosh = true; axeSound("swing"); }   // R22: the axe coming round
  if (!at.done && at.t >= a.at) { at.done = true; resolveMelee(a); }
  // buffer the next move: a fresh press late in this one (no endless buffering from a held button)
  if (punchEdge && at.t > a.at * 0.5) pl.queued = mouse.r && fists ? "heavy" : "punch";
  if (kickEdge && at.t > a.at * 0.5) pl.queued = "kick";
  if (at.t >= a.dur) {
    pl.atk = null;
    if (at.kind === "kick" || at.kind === "round") { pl.kickT = at.kind === "kick" ? 0.55 : 0; pl.comboT = 0; }
    else pl.comboT = at.kind === "upper" || at.kind === "heavy" ? 0 : 0.6;        // the uppercut ends a combo
    // recovery: finishers, heavy punches and the roundhouse leave you open for a moment
    pl.cool = at.kind === "upper" || at.kind === "heavy" || at.kind === "round" ? 0.42 : at.kind === "bat" ? 0.18 : at.kind === "axe" ? AXE_COOL : 0;
    if (pl.whiff) { pl.cool += pl.whiff; pl.whiff = 0; }   // P1: overbalanced after a miss
    if (pl.queued && canAct && pl.cool <= 0) startMelee(pl.queued === true ? "punch" : pl.queued);
    pl.queued = false;
  }
}
// an NPC's punch arriving: dodge it, block it, or take it
export function npcStrike(p, d, ux, uz) {
  const a = ATK[p.atkKind];
  if (player.down > 0 || overlayT > 0 || d > a.reach + 0.3) return;
  if (pl.dodgeT > 0.06) return;                                   // slipped it
  const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
  sfxPunch(player.pos.x, player.pos.y + 1.2, player.pos.z, a.dmg >= 20 && !pl.block, !!a.wide);
  if (pl.block && -(ux * fx + uz * fz) > 0.35) {                    // caught on the guard
    playerHurt(a.dmg * 0.08, p.pos.x, p.pos.z);
    swayKick(pl.sw ||= newSway(), -0.8, 0, 0, -0.6, 0);   // the guard soaks it, you rock a little
    p.fs = "stagger"; p.fsT = p.fsDur = 0.5;
    set_camShake(Math.max(camShake, 0.03)); set_hitStop(0.03);
    return;
  }
  playerHurt(a.dmg * 0.55, p.pos.x, p.pos.z);
  // no stun-lock for you either: a third hit in quick succession and you shake it off for a second
  if (simNow - (pl.chainT0 ?? -9) > 1.8) { pl.chainN = 0; pl.chainT0 = simNow; }
  pl.chainN = (pl.chainN || 0) + 1;
  if ((pl.poiseT || 0) > simNow) { pl.react = Math.max(pl.react, 0.15); pl.reactKind = a.react; pl.reactAmp = 0.4; set_camShake(Math.max(camShake, 0.03)); return; }
  if (pl.chainN >= 3) { pl.poiseT = simNow + 1.1; pl.chainN = 0; }
  pl.react = 0.42; pl.reactKind = a.react; pl.reactSide = a.side ? 1 : -1; pl.reactAmp = a.dmg < 14 ? 0.75 : 1;
  hitFeel(pl, a.react, pl.reactSide, pl.reactAmp * 1.1);   // P1: you rock with it and wobble back
  pl.kbx = ux * a.kb * 0.8; pl.kbz = uz * a.kb * 0.8;
  if (pl.atk && pl.atk.t < ATK[pl.atk.kind].at * 0.8) pl.atk = null;  // a clean hit interrupts your wind-up
  set_camShake(Math.max(camShake, 0.07)); set_hitStop(0.04);
  if (Math.random() < a.knock * 0.45) knockPlayer(ux * 3, uz * 3, 4, 1.5);
}
export function playerFire() {
  const activity = actCur();
  const practice = activity?.phase !== "lobby" && activity?.def.practiceShot;
  if (practice && (activity.phase !== "run" || activity.done || curW().id !== "pistol")) return;
  const w = curW(), inv = pl.inv[w.id];
  if (godOn()) inv.mag = w.mag + 1;   // never empty, never reloads
  if (pl.reloadT > 0) return;
  if (inv.mag <= 0) { if (inv.res > 0) pl.reloadT = w.reload; else sfxDryFire(); return; }
  inv.mag--;
  const onFoot = session.mode === "foot";
  aimPoint(_aimPt);
  if (riding) clampRideAt(_aimPt);   // a passenger shoots only out of their own window (ride-aim.js)
  const oneHand = onFoot && skydive(player.air);   // stage 14.6 / 14.8: skydiving, the gun in one hand
  const hop = onFoot && airHop(player.air);   // stage 14.8: a jump or a drop: both hands, a little wilder
  if (oneHand && !player.air.chute) {
    // freefall: you lie on the air, so the shot leaves from the gun-hand shoulder wherever it is
    player.rig.armL.getWorldPosition(_o);
    const ax = _aimPt.x - _o.x, ay = _aimPt.y - _o.y, az = _aimPt.z - _o.z, L = Math.hypot(ax, ay, az) || 1;
    _o.set(_o.x + (ax / L) * 0.6, _o.y + (ay / L) * 0.6, _o.z + (az / L) * 0.6);
  } else if (oneHand) {
    // the canopy keeps flying its way: the arm swings round to the aim, the muzzle out from the gun-hand shoulder
    const ax = _aimPt.x - player.pos.x, az = _aimPt.z - player.pos.z, L = Math.hypot(ax, az) || 1;
    _o.set(player.pos.x + (ax / L) * 0.6 - Math.cos(player.heading) * 0.18, player.pos.y + 1.38, player.pos.z + (az / L) * 0.6 + Math.sin(player.heading) * 0.18);
  } else if (onFoot) {
    // muzzle sits out in front at shoulder height (the arm pose lags a frame)
    const ax = _aimPt.x - player.pos.x, az = _aimPt.z - player.pos.z;
    player.heading = Math.atan2(ax, az);
    const reach = 0.55 + (w.long ? 0.35 : w.id === "smg" || w.id === "revolver" ? 0.15 : 0) + 0.6 * STANCE.p;   // prone: the shoulders are out ahead
    _o.set(player.pos.x + Math.sin(player.heading) * reach, player.pos.y + 1.42 - stanceDrop(), player.pos.z + Math.cos(player.heading) * reach);
  } else {
    // drive-by: lean out of the window on the side you're aiming (P4: the driver can't shoot straight back)
    if (!car.isBike) {
      const raw = yawIn(car.pos, car.heading, _aimPt), y = clampDriver(raw, car.doors && car.doors[0] ? car.doors[0].side : 1);
      if (y !== raw) { const h = car.heading + y, d = Math.max(4, Math.hypot(_aimPt.x - car.pos.x, _aimPt.z - car.pos.z)); _aimPt.set(car.pos.x + Math.sin(h) * d, _aimPt.y, car.pos.z + Math.cos(h) * d); }
    }
    const lx = _aimPt.x - car.pos.x, lz = _aimPt.z - car.pos.z;
    const side = (lx * Math.cos(car.heading) - lz * Math.sin(car.heading)) >= 0 ? 1 : -1;
    vLocalToWorld(car, side * (car.halfW + 0.35), car.isBike ? 0.2 : 0.4, _o);
    _o.y = car.pos.y + car.bodyY + (car.isBike ? 0.75 : 0.75);
  }
  // stage 14.3: the flash, the tracer's start and the brass come from the gun you can see (the bullet still leaves from
  // the chest-high point above, so what it can hit is unchanged); the flame shoots out along the shot
  _fd.subVectors(_aimPt, _o).normalize();
  const gm = (onFoot || driveGunUp()) && gunModels[pl.wi];
  _fo.copy(_o);
  if (gm && gm.visible && gunGroup.visible) { gm.userData.muzzle.getWorldPosition(_mz); if (_mz.distanceTo(_o) < (onFoot ? 0.8 : 2.2)) _fo.copy(_mz); }   // P4: the driver's gun out of the window
  if (DB.on) leanKick(DB, w.kick);   // P4: the kick shoves a leaning shooter back in a little
  muzzleFlash(_fo, w.id === "shotgun" || w.id === "sniper" || w.id === "revolver", w.rocket ? "rocket" : w.id, _fd, w.flash);
  pl.recoil = w.kick * (oneHand ? ONE_HAND.kick : hop ? AIR.kick : 1);   // one hand (or no footing) can't hold it down as well
  if (onFoot) {
    set_camShake(Math.max(camShake, w.shake * 0.5));
    // the view kicks up a little; full-autos climb, but only so far (keeps a held trigger controllable)
    pl.recoilCam = Math.min(w.climb ?? 1, pl.recoilCam + w.kick * 0.55); pl.recoilSide = rr2(-1, 1) * w.kick * 0.25;
    if (w.pump) pl.ejectT = 0.32;   // pump / bolt: the shell comes out when the action is worked
    else if (w.id !== "revolver") ejectBrass(false);   // brass out of the ejection port (the revolver keeps its own)
  }
  if (w.rocket) {   // a real projectile: flies, trails smoke, blows up on whatever it hits
    _d.subVectors(_aimPt, _o).normalize();
    let tg = null;
    if (hw.lock) {   // homes only on a target you held in the lock window long enough (ring turns red); otherwise it flies straight
      const o = hw.lock, y = hw.lockY;
      tg = () => (o.wreck || o.mode === "off" || o.ko || o.state === "down" || o.dead ? null : _rkT.set(o.pos.x, (o.pos.y || 0) + y, o.pos.z));
    }
    fireRocket(_o, _d, riding ? (net.peers.get(riding.id) || {}).veh : onFoot ? null : car, tg, 62, 3);
    addTracer(_o, _aimPt);
    shotsHeard(_o.x, _o.z, true);
    if (inv.mag <= 0 && inv.res > 0) pl.reloadT = w.reload;
    return;
  }
  for (let k = 0; k < w.pellets; k++) {
    _d.subVectors(_aimPt, _o).normalize();
    const spr = w.spread * (oneHand ? ONE_HAND.spread : hop ? AIR.spread : 1);
    _d.x += rr2(-spr, spr); _d.y += rr2(-spr, spr) * 0.6; _d.z += rr2(-spr, spr);
    _d.normalize();
    const h = rayHit(_o, _d, w.range, "player", riding ? (net.peers.get(riding.id) || {}).veh : onFoot ? null : car);
    addTracer(k ? _o : _fo, h.point);
    if (practice) {
      // Practice rounds use the real muzzle, spread and first hit, without world damage.
      if (practice(activity.ctx, h)) { pl.hitMark = .15; sfxImpact("wall", h.point); }
      continue;
    }
    const wasUp = h.kind === "ped" && !h.obj.ko && h.obj.state !== "down";
    applyHit(h, w.dmg, _d, true);
    if (h.kind === "wall" || h.kind === "ground") bulletHole(h, _d);
    if (k === 0) sfxImpact(h.obj?.water ? "water" : h.kind, h.point);
    if (h.kind === "ped" || h.kind === "veh" || h.kind === "traffic" || h.kind === "pheli") pl.hitMark = Math.max(pl.hitMark, 0.12);
    if (wasUp && (h.obj.ko || h.obj.hp <= 0)) { pl.hitMark = 0.3; pl.hitKill = 0.35; }   // took them down: the marker flashes red
  }
  if (!practice) shotsHeard(_o.x, _o.z, true);
  if (inv.mag <= 0 && inv.res > 0) pl.reloadT = w.reload;
}
// a spent case out of the ejection port, to the gun's right (stage 14.3: from the gun you can see)
const _fd = new THREE.Vector3(), _fo = new THREE.Vector3(), _mz = new THREE.Vector3();
export function ejectBrass(mag) {
  const w = curW(), gm = gunModels[pl.wi], h = player.heading;
  const rx = Math.cos(h), rz = -Math.sin(h);
  if (gm && gm.visible && gunGroup.visible) {
    gm.updateWorldMatrix(true, false);
    gm.localToWorld(_mz.set(0, mag ? -0.02 : 0.02, mag ? -0.1 : 0.06));
    ejectCasing(_mz.x, _mz.y, _mz.z, mag ? 0 : -rx, mag ? 0 : -rz, w.id === "shotgun", mag);
  } else ejectCasing(player.pos.x - Math.sin(h) * 0.2 - rx * 0.2, player.pos.y + 1.35, player.pos.z - Math.cos(h) * 0.2 - rz * 0.2, -rx, -rz, w.id === "shotgun", mag);
}
// ---- an NPC (armed civilian or cop) firing at you
export function npcFire(p, dmg, accuracy) {
  const onFoot = session.mode === "foot";
  const tgt = onFoot ? player.pos : car.pos;
  _o.set(p.pos.x + Math.sin(p.heading) * 0.5, p.pos.y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
  const miss = Math.random() > accuracy;
  _aimPt.set(tgt.x + (miss ? rr2(-1.6, 1.6) : 0), tgt.y + (onFoot ? stanceAimY() : 0.8) + (miss ? rr2(-0.5, 0.9) : 0), tgt.z + (miss ? rr2(-1.6, 1.6) : 0));
  _d.subVectors(_aimPt, _o).normalize();
  const h = rayHit(_o, _d, 80, p, null);
  muzzleFlash(_o, false);
  addTracer(_o, h.point);
  if (h.kind === "wall" || h.kind === "ground") bulletHole(h, _d);
  sfxImpact(h.obj?.water ? "water" : h.kind, h.point);
  if (h.kind === "player") playerHurt(dmg, p.pos.x, p.pos.z);
  else if (h.kind === "veh" && h.obj === car && session.mode !== "foot") {
    damageVehicle(car, dmg * 0.07, h.point.x, h.point.z);
    shootGlass(car, h.point, _d);   // stage 15.5: they can shoot your windows out
    if (!car.isBike) playerHurt(dmg * 0.12, p.pos.x, p.pos.z);     // glass and doors stop most of it
    else playerHurt(dmg * 0.8, p.pos.x, p.pos.z);                   // nothing between you and them on a bike
  } else applyHit(h, dmg, _d, false);
  if (h.kind !== "player") shotsHeard(_o.x, _o.z, false);
}
// ---- civilian who fights back: armed ones keep their distance and shoot, others brawl
export function updateFighter(p, dt) {
  p.fightT += dt;
  p.mad -= dt;
  const onFoot = session.mode === "foot";
  const tgt = onFoot ? player.pos : car.pos;
  const dx = tgt.x - p.pos.x, dz = tgt.z - p.pos.z, d = Math.hypot(dx, dz);
  turnToward(p, dx, dz, 10, dt);
  if (d > 45 || p.mad < -8 || overlayT > 0) { p.state = "walk"; rejoinWalk(p); return 0; }
  p.cool = (p.cool || 0) - dt;
  let spd = 0;
  if (p.armed) {
    if (d > 15) spd = 4.4;
    else if (d < 5) spd = -2.5;
    if (d < 30 && p.cool <= 0 && hasLOS(p.pos, tgt)) {
      p.cool = rr2(0.8, 1.3);
      npcFire(p, 6, THREE.MathUtils.clamp(0.45 - d * 0.012 - (onFoot ? player.vel.length() * 0.035 : car.vel.length() * 0.02), 0.06, 0.45));
      p.shootT = 0.4;
    }
  } else {
    if (!onFoot) { if (p.fightT > 3) scarePed(p, -dx, -dz, 5); return 0; }   // can't punch a car
    return brawl(p, dt, d, dx, dz);
  }
  if (spd !== 0 && d > 0.01) {
    const s = Math.min(Math.abs(spd) * dt, Math.max(0, d - 1.0));
    p.pos.x += (dx / d) * s * Math.sign(spd); p.pos.z += (dz / d) * s * Math.sign(spd);
  }
  return Math.abs(spd);
}
// ---- street brawler: square up, circle, telegraph a punch, take turns with their mates
export function setFs(p, fs, t) { p.fs = fs; p.fsT = p.fsDur = t; }
export function brawl(p, dt, d, dx, dz) {
  p.fsT -= dt;
  let mv = 0, strafe = 0;
  const ux = dx / (d || 1), uz = dz / (d || 1);
  switch (p.fs) {
    case "circle": {
      mv = THREE.MathUtils.clamp((d - 1.45) * 3, -2, 3.5);
      strafe = (p.cw || 1) * 1.1;
      if (Math.random() < dt * 0.5) p.cw = -(p.cw || 1);
      // sees your swing coming: sometimes covers up
      if (pl.atk && pl.atk.id !== p.sawAtk && pl.atk.target && pl.atk.target.ped === p) {
        p.sawAtk = pl.atk.id;
        if (Math.random() < 0.25) { setFs(p, "block", 0.6); break; }
      }
      if (p.fsT <= 0) {
        if (d < 2.3 && player.down <= 0 && simNow - lastBrawlAtk > 0.6) {   // one attacker at a time
          set_lastBrawlAtk(simNow);
          p.atkKind = ["jab", "jab", "cross", "hook", "body"][Math.floor(Math.random() * 5)];
          setFs(p, "windup", p.atkKind === "hook" ? 0.5 : 0.38);
        } else p.fsT = 0.25;
      }
      break;
    }
    case "windup":
      mv = d > 1.05 ? 2.4 : 0;
      if (p.fsT <= 0) { setFs(p, "strike", 0.2); npcStrike(p, d, ux, uz); }
      break;
    case "strike": if (p.fsT > p.fsDur * 0.5 && d > 1.05) mv = 2.6; if (p.fsT <= 0) setFs(p, "recover", rr2(0.3, 0.55)); break;   // P1: steps into the punch
    case "recover": mv = -0.8; if (p.fsT <= 0) setFs(p, "circle", rr2(0.5, 1.3)); break;
    case "stagger": mv = -0.5; if (p.fsT <= 0) setFs(p, "circle", rr2(0.35, 0.9)); break;
    case "block": if (p.fsT <= 0) setFs(p, "circle", rr2(0.3, 0.8)); break;
    default:   // approach
      mv = d > 1.7 ? 4.6 : 0;
      if (d <= 1.85) setFs(p, "circle", rr2(0.4, 1.1));
  }
  if (mv > 0) mv = Math.min(mv, Math.max(0, d - 0.95) / Math.max(dt, 1e-3));
  p.pos.x += (ux * mv - uz * strafe) * dt;
  p.pos.z += (uz * mv + ux * strafe) * dt;
  return Math.hypot(mv, strafe);
}
// ---- officers on foot: cuff you at one star, open fire from two
export function copShoot(p, d, dt, rt) {
  p.cool = (p.cool || 0) - dt;
  // rt: a friend online this officer is after (P6, cop-targets.js); otherwise me
  const tgt = rt ? rt.pos : session.mode === "foot" ? player.pos : car.pos;
  const aimY = () => (rt ? (rt.foot ? 1.15 : 0.8) : session.mode === "foot" ? stanceAimY() : 0.8);
  if (p.cool <= 0 && d < 46 && hasLOS(p.pos, tgt)) {
    // a tree, pole, parked car or wall in the way: don't waste the shot, step out for a clear line (updateCop)
    _lofO.set(p.pos.x + Math.sin(p.heading) * 0.5, p.pos.y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
    _lofD.set(tgt.x - _lofO.x, tgt.y + aimY() - _lofO.y, tgt.z - _lofO.z);
    const L = _lofD.length(); _lofD.divideScalar(L || 1);
    const h = rayHit(_lofO, _lofD, L, p, null);
    if (h.kind === "wall" && h.t < L - 1) {
      // look for a spot a few steps to either side (or a little closer) with a clear line, and go there (updateCop)
      p.blockedT = 1.6; p.cool = 0.4;
      if (!p.peek || p.peekT <= 0) {
        p.peek = null; p.peekT = 1.6;
        const fx = _lofD.x, fz = _lofD.z, fl = Math.hypot(fx, fz) || 1, ux = fx / fl, uz = fz / fl;
        for (const [sd, fw] of PEEK) {
          const x = p.pos.x - uz * sd + ux * fw, z = p.pos.z + ux * sd + uz * fw;
          _lofO.set(x + ux * 0.5, p.pos.y + 1.4, z + uz * 0.5);
          _lofD.set(tgt.x - _lofO.x, tgt.y + aimY() - _lofO.y, tgt.z - _lofO.z);
          const L2 = _lofD.length(); _lofD.divideScalar(L2 || 1);
          const h2 = rayHit(_lofO, _lofD, L2, p, null);
          if (!(h2.kind === "wall" && h2.t < L2 - 1) && canWalkTo(p, x, z)) { p.peek = { x, z }; break; }
        }
        // QA (Dec 14): none of those clear it (a long wall or a walled lot between you): head round it to a spot on a
        // ring around you at a firing distance, a little further round each time, so they don't stay pinned to the wall
        if (!p.peek) {
          const r = THREE.MathUtils.clamp(d, 20, 32), b0 = Math.atan2(p.pos.x - tgt.x, p.pos.z - tgt.z);
          for (const a of FLANK) {
            const x = tgt.x + Math.sin(b0 + a) * r, z = tgt.z + Math.cos(b0 + a) * r;
            _lofO.set(x, p.pos.y + 1.4, z);
            _lofD.set(tgt.x - x, tgt.y + aimY() - _lofO.y, tgt.z - z);
            const L2 = _lofD.length(); _lofD.divideScalar(L2 || 1);
            const h2 = rayHit(_lofO, _lofD, L2, p, null);
            if (!(h2.kind === "wall" && h2.t < L2 - 1) && passGap(p.pos.x, p.pos.z, x, z, tgt) > 18) { p.peek = { x, z }; p.peekT = 4; break; }
          }
        }
      }
      return;
    }
    p.peek = null;
    p.cool = rr2(1.4, 2.3);
    const mv = rt ? rt.vel.length() : session.mode === "foot" ? player.vel.length() : car.vel.length();
    const acc = THREE.MathUtils.clamp(0.3 - d * 0.005 - mv * 0.04, 0.05, 0.3);   // they fire from further back; moving targets are hard to hit
    if (rt) copFireRemote(p, rt, 4, acc); else npcFire(p, 4, acc);
    p.shootT = 0.4;
  }
}

const _lofO = new THREE.Vector3(), _lofD = new THREE.Vector3();
// side offset, forward offset (m) to try when an officer's shot is blocked
const PEEK = [[3, 0], [-3, 0], [5, 0], [-5, 0], [3, -2], [-3, -2], [8, 0], [-8, 0]];
// QA (Dec 14): a peek spot on the far side of a wall can't be walked to (officers stood pressed to a lot wall for good)
function canWalkTo(p, x, z) {
  _lofO.set(p.pos.x, p.pos.y + 0.6, p.pos.z);
  _lofD.set(x - p.pos.x, 0, z - p.pos.z);
  const L = _lofD.length(); if (L < 0.01) return true;
  _lofD.divideScalar(L);
  const h = rayHit(_lofO, _lofD, L, p, null);
  return !(h.kind === "wall" && h.t < L - 0.2);
}
// closest the walk from (ax,az) to (bx,bz) comes to the target: a flank route mustn't cut in close to you
function passGap(ax, az, bx, bz, t) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const k = L2 > 1e-6 ? THREE.MathUtils.clamp(((t.x - ax) * dx + (t.z - az) * dz) / L2, 0, 1) : 0;
  return Math.hypot(ax + dx * k - t.x, az + dz * k - t.z);
}
// angles (radians) round you to try when the officer has to go round a wall to get a shot
const FLANK = [0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8, 2.3, -2.3];
export function init() {
  // ---- stage 14.2: heavy punch (RMB + LMB out of the guard), front kick and roundhouse (F / middle button).
  // Arms stay in the guard for kicks (online friends see the guard); `leg` is the kicking leg [thigh x, thigh z, knee] at wind-up and impact.
  Object.assign(ATK, {
    heavy: { side: 1, wind: [-0.05, 0, -0.45, -2.45], hit: [-1.56, 0, -0.08, -0.04], tw: [0.6, -0.65], dur: 0.66, at: 0.3, dmg: 30, reach: 1.3, kb: 5.2, knock: 0.45, react: "head", heavy: true, breaks: true },
    kick: { side: 1, wind: [-0.55, 0, -0.35, -2.1], hit: [-0.55, 0, -0.35, -2.1], tw: [0.1, -0.05], dur: 0.58, at: 0.24, dmg: 17, reach: 1.55, kb: 4.2, knock: 0.12, react: "body", kick: true,
      leg: { wind: [-1.25, 0, 1.75], hit: [-1.5, 0, 0.08] } },
    round: { side: 1, wind: [-0.6, 0, -0.5, -2.1], hit: [-0.6, 0, -0.5, -2.1], tw: [0.4, -0.95], dur: 0.72, at: 0.32, dmg: 24, reach: 1.5, kb: 4.6, knock: 0.35, react: "hook", kick: true, breaks: true, arc: 0.05,
      leg: { wind: [-0.7, 0.9, 1.7], hit: [-1.05, 1.15, 0.12] } },
  });
  ATK.hook.arc = 0.2;
  exaggerate(ATK, GUARD_L, GUARD_R);   // P1 melee overhaul: bigger wind-ups, more twist, more knockback, heavier timing (melee-feel.js)
  ATK.axe = { ...AXE_ATK };            // R22: the battle axe, tuned on its own (axe.js), after the overhaul so it isn't scaled twice
  // ---- pickups around the city (respawn after a while)
  pickups = [];
  {
    const kinds = ["health", "health", "health", "health", "health", "health", "health", "health",
      "armor", "armor", "armor", "armor", "armor", "armor",
      "bat", "rifle", "pistol", "revolver", "smg", "shotgun", "sniper",          // spawn neighbourhood first (see below)
      "bat", "bat", "pistol", "pistol", "revolver", "revolver", "smg", "smg", "smg",
      "rifle", "rifle", "rifle", "shotgun", "shotgun", "shotgun", "sniper"];
    const PCOL = { health: 0x46e06a, armor: 0x3a8bff, bat: 0xd9a066, pistol: 0xffc84a, revolver: 0xffe28a, smg: 0xffa040,
      rifle: 0xff7a3a, shotgun: 0xff5a3a, sniper: 0xc98bff };
    const NEAR = [[-8.4, -132], [-8.4, -86], [8.4, -150], [8.4, -118], [-22, -100.4], [22, -100.4], [-22, -83.6]];   // sidewalks
    let s = 4242;
    const prnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    kinds.forEach((kind, i) => {
      let p;
      if (NEWMAP) {   // stage 27 new map: on the sidewalks; the spawn ones on the sidewalks round the start
        const near = i === 0 ? { x: SPAWN.x, z: SPAWN.z, r: 30 } : i >= 14 && i < 21 ? { x: SPAWN.x, z: SPAWN.z, r: 70 } : null;
        p = sidewalkSpot(prnd(), prnd(), prnd(), new THREE.Vector3(), near);
      } else {
      let bi, bj;
      do { bi = Math.floor(prnd() * N); bj = Math.floor(prnd() * N); } while (zoneOf(bi, bj) === "garage" || zoneOf(bi, bj) === "racehq" || zoneOf(bi, bj) === "police" || zoneOf(bi, bj) === "precinct" || zoneOf(bi, bj) === "style");
      const k = Math.floor(prnd() * 4);
      p = cornerPos(bi, bj, k, new THREE.Vector3());
      p.x += (k === 0 || k === 3 ? 1 : -1) * 6; // a few steps along the sidewalk from the corner
      if (i === 0) p.set(-8.4, 0, -108);     // one health right by spawn
      if (i >= 14 && i < 21) p.set(NEAR[i - 14][0], 0, NEAR[i - 14][1]);   // one of each weapon a short walk away
      }
      const g = new THREE.Group();
      const col = new THREE.Color(PCOL[kind]);
      const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col.clone().multiplyScalar(0.6), roughness: 0.3, metalness: 0.3 });
      if (kind === "health") {
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.16), mat));
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.16), mat));
      } else if (kind === "armor") {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.42, 6), mat);
        g.add(m);
      } else {   // the actual weapon, lying on its side and slowly turning
        const m = buildWeapon(WEAPONS[WI[kind]], mat, mat);
        m.rotation.set(0, 0, Math.PI / 2);
        m.scale.setScalar(kind === "bat" ? 1.1 : 1.6);
        m.position.x = kind === "bat" ? -0.4 : -0.25;
        g.add(m);
      }
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.62, 28).rotateX(-Math.PI / 2),
        groundDecal(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }), 0.1));
      ring.position.y = -0.85;
      g.add(ring);
      g.position.set(p.x, 0.95 + p.y, p.z);   // p.y: the ground (0 on the old map)
      scene.add(g);
      pickups.push({ kind, g, pos: g.position, t: 0, col: PCOL[kind], y0: p.y });
    });
  }
}
