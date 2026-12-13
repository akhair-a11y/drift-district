// melee combos, NPC brawlers, NPC gunfire, cops on foot
import * as THREE from "three";
import { ui } from "./ctx.js";
import { net, remoteTargets, scene } from "./00-scene.js";
import { N, zoneOf } from "./01-city-layout.js";
import { car } from "./04-vehicles.js";
import { player, session, spawnP, vLocalToWorld } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { rr2 } from "./07-traffic.js";
import { ATK, COMBO, cornerPos, knockPed, peds, rejoinWalk, scarePed, turnToward } from "./08-peds.js";
import { _rkT, camShake, damageVehicle, fireRocket, set_camShake, simNow } from "./10-damage-explosions.js";
import { crime, hasLOS } from "./11-wanted.js";
import { overlayT } from "./14-law-loop.js";
import { knockPlayer } from "./16-onfoot-falls.js";
import { WEAPONS, WI, _aimPt, _d, _o, addTracer, aimPoint, applyHit, buildWeapon, bulletHole, canTarget, curW, ejectCasing, findAuto, godOn, hw, lastBrawlAtk, mouse, muzzleFlash, pl, playerHurt, provoke, rayHit, set_hitStop, set_lastBrawlAtk, shotsHeard } from "./18-combat-core.js";
import { netDirect } from "./23-online.js";
import { riding } from "./25-passengers.js";
import { sfxDryFire, sfxImpact, sfxPunch } from "./37-audio.js";

// state owned by this file
export let pickups;

/* ---- melee: auto-targeted combos (jab, cross, hook, uppercut) or bat swings.
   You turn to and step into the nearest opponent; RMB blocks, SPACE dodges. */
export function startMelee() {
  const w = curW();
  const kind = w.id === "bat" ? "bat" : COMBO[pl.comboT > 0 ? pl.combo % COMBO.length : 0];
  pl.combo = pl.comboT > 0 ? pl.combo + 1 : 1;
  pl.atk = { kind, t: 0, done: false, target: ui.cfgRef.current.autoAim ? findAuto(4.5, true) : null, id: ++pl.atkId };
  pl.queued = false; pl.guardT = 5; pl.block = false;
}
export function meleeHit(p, a, dx, dz) {
  if (p.pos) sfxPunch(p.pos.x, (p.pos.y || 0) + 1.2, p.pos.z, a.dmg >= 20, !!a.wide);
  if (godOn()) a = { ...a, dmg: a.dmg * 2 };
  if (p.remote && p.pvp) {
    netDirect(p.peer.id, { k: "pvp", d: a.dmg, dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100, kb: a.kb, kn: a.knock, r: a.react });
    pl.hitMark = 0.15; set_hitStop(0.06); set_camShake(Math.max(camShake, 0.05));
    return;
  }
  if (p.remote) {
    netDirect(p.peer.id, { k: "cophit", i: p.idx, d: a.dmg, dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100, kb: a.kb, kn: a.knock, r: a.react });
    pl.hitMark = 0.15; set_hitStop(0.05); set_camShake(Math.max(camShake, 0.05));
    crime("ramcop", true);
    return;
  }
  // facing you with a high guard: the punch lands on the gloves
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  const blocked = p.fs === "block" && -(dx * fx + dz * fz) > 0.4;
  pl.hitMark = 0.15;
  if (blocked) {
    p.kbx = dx * 0.9; p.kbz = dz * 0.9;
    set_hitStop(0.03); set_camShake(Math.max(camShake, 0.03));
    p.fsT = Math.max(p.fsT, 0.15);
    return;
  }
  p.hp -= a.dmg;
  p.react = 0.42; p.reactKind = a.react; p.reactSide = a.side ? -1 : 1;
  p.kbx = dx * a.kb; p.kbz = dz * a.kb;
  p.flinch = 0;
  if (a.dmg > 15) spawnP(p.pos.x, 1.55, p.pos.z, dx * 1.5, rr2(0.3, 1), dz * 1.5, 0.06, 0.3, 0x7a1414);
  set_hitStop(0.055 + (a.knock > 0.3 ? 0.035 : 0));
  set_camShake(Math.max(camShake, 0.04 + a.kb * 0.012));
  if (p.hp <= 0) {
    knockPed(p, dx * 6, dz * 6, 14); p.ko = true; p.koT = 0;
    crime(p.cop ? "copkill" : "hitped");
    return;
  }
  crime(p.cop ? "ramcop" : "hitped");
  if (Math.random() < a.knock) knockPed(p, dx * a.kb * 1.5, dz * a.kb * 1.5, 7);   // floored, gets back up
  else {
    if (p.state === "fight" && !p.armed) { p.fs = "stagger"; p.fsT = p.fsDur = 0.45; }   // interrupts their swing
    provoke(p);
  }
}
export function resolveMelee(a) {
  const fx = Math.sin(player.heading), fz = Math.cos(player.heading);
  const minCos = a.wide ? -0.15 : 0.25;
  let victim = null, bd = 1e9;
  const tryP = (p) => {
    if (!canTarget(p) && !(p.state === "getup")) return;
    const dx = p.pos.x - player.pos.x, dz = p.pos.z - player.pos.z, d = Math.hypot(dx, dz);
    if (d > a.reach + 0.4 || (dx * fx + dz * fz) / (d || 1) < minCos) return;
    if (d < bd) { bd = d; victim = p; }
  };
  if (pl.atk.target) tryP(pl.atk.target.ped);
  if (!victim) for (const p of peds) tryP(p);
  if (!victim) for (const p of remoteTargets) tryP(p);
  if (!victim) return;
  const dx = victim.pos.x - player.pos.x, dz = victim.pos.z - player.pos.z, d = Math.hypot(dx, dz) || 1;
  meleeHit(victim, a, dx / d, dz / d);
  if (a.wide) for (const p of peds) {   // a bat swing can clip a second person
    if (p === victim || !canTarget(p)) continue;
    const ex = p.pos.x - player.pos.x, ez = p.pos.z - player.pos.z, e = Math.hypot(ex, ez);
    if (e < a.reach && (ex * fx + ez * fz) / (e || 1) > 0.1) { meleeHit(p, { ...a, dmg: a.dmg * 0.6, knock: 0.2 }, ex / e, ez / e); break; }
  }
}
export function updateMelee(dt, canAct) {
  const press = canAct && (mouse.l || keys.atk);
  pl.block = canAct && mouse.r && !pl.atk;
  if (pl.block) pl.guardT = 3;
  if (!pl.atk) {
    if (press && pl.cool <= 0) startMelee();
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
      const step = Math.min(want, 6.5 * dt);
      player.pos.x += (dx / d) * step; player.pos.z += (dz / d) * step;
    }
  }
  if (!at.done && at.t >= a.at) { at.done = true; resolveMelee(a); }
  if (press && at.t > a.at * 0.7) pl.queued = true;      // buffer the next punch: hold to keep the combo going
  if (at.t >= a.dur) {
    pl.atk = null;
    pl.comboT = at.kind === "upper" ? 0 : 0.6;        // the uppercut ends a combo
    pl.cool = at.kind === "upper" || at.kind === "bat" ? 0.18 : 0;
    if (pl.queued && canAct && pl.cool <= 0) startMelee();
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
    p.fs = "stagger"; p.fsT = p.fsDur = 0.5;
    set_camShake(Math.max(camShake, 0.03)); set_hitStop(0.03);
    return;
  }
  playerHurt(a.dmg * 0.55, p.pos.x, p.pos.z);
  pl.react = 0.42; pl.reactKind = a.react; pl.reactSide = a.side ? 1 : -1;
  pl.kbx = ux * a.kb * 0.8; pl.kbz = uz * a.kb * 0.8;
  if (pl.atk && pl.atk.t < ATK[pl.atk.kind].at * 0.8) pl.atk = null;  // a clean hit interrupts your wind-up
  set_camShake(Math.max(camShake, 0.07)); set_hitStop(0.04);
  if (Math.random() < a.knock * 0.45) knockPlayer(ux * 3, uz * 3, 4, 1.5);
}
export function playerFire() {
  const w = curW(), inv = pl.inv[w.id];
  if (godOn()) inv.mag = w.mag + 1;   // never empty, never reloads
  if (pl.reloadT > 0) return;
  if (inv.mag <= 0) { if (inv.res > 0) pl.reloadT = w.reload; else sfxDryFire(); return; }
  inv.mag--;
  const onFoot = session.mode === "foot";
  aimPoint(_aimPt);
  if (onFoot) {
    // muzzle sits out in front at shoulder height (the arm pose lags a frame)
    const ax = _aimPt.x - player.pos.x, az = _aimPt.z - player.pos.z;
    player.heading = Math.atan2(ax, az);
    const reach = 0.55 + (w.long ? 0.35 : w.id === "smg" || w.id === "revolver" ? 0.15 : 0);
    _o.set(player.pos.x + Math.sin(player.heading) * reach, player.pos.y + 1.42, player.pos.z + Math.cos(player.heading) * reach);
  } else {
    // drive-by: lean out of the window on the side you're aiming
    const lx = _aimPt.x - car.pos.x, lz = _aimPt.z - car.pos.z;
    const side = (lx * Math.cos(car.heading) - lz * Math.sin(car.heading)) >= 0 ? 1 : -1;
    vLocalToWorld(car, side * (car.halfW + 0.35), car.isBike ? 0.2 : 0.4, _o);
    _o.y = car.pos.y + car.bodyY + (car.isBike ? 0.75 : 0.75);
  }
  muzzleFlash(_o, w.id === "shotgun" || w.id === "sniper" || w.id === "revolver", w.rocket ? "rocket" : w.id);
  pl.recoil = w.kick;
  if (onFoot) {
    set_camShake(Math.max(camShake, w.shake * 0.5));
    pl.recoilCam += w.kick * 0.55; pl.recoilSide = rr2(-1, 1) * w.kick * 0.25;   // the view kicks up a little
    if (w.id !== "revolver") {   // brass out of the ejection port (the revolver keeps its own)
      const rx = Math.cos(player.heading), rz = -Math.sin(player.heading);
      ejectCasing(_o.x - Math.sin(player.heading) * 0.35, _o.y + 0.05, _o.z - Math.cos(player.heading) * 0.35, rx, rz, w.id === "shotgun");
    }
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
    _d.x += rr2(-w.spread, w.spread); _d.y += rr2(-w.spread, w.spread) * 0.6; _d.z += rr2(-w.spread, w.spread);
    _d.normalize();
    const h = rayHit(_o, _d, w.range, "player", riding ? (net.peers.get(riding.id) || {}).veh : onFoot ? null : car);
    addTracer(_o, h.point);
    applyHit(h, w.dmg, _d, true);
    if (h.kind === "wall" || h.kind === "ground") bulletHole(h, _d);
    if (k === 0) sfxImpact(h.kind, h.point);
    if (h.kind === "ped" || h.kind === "veh" || h.kind === "traffic" || h.kind === "pheli") pl.hitMark = 0.12;
  }
  shotsHeard(_o.x, _o.z, true);
  if (inv.mag <= 0 && inv.res > 0) pl.reloadT = w.reload;
}
// ---- an NPC (armed civilian or cop) firing at you
export function npcFire(p, dmg, accuracy) {
  const onFoot = session.mode === "foot";
  const tgt = onFoot ? player.pos : car.pos;
  _o.set(p.pos.x + Math.sin(p.heading) * 0.5, p.pos.y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
  const miss = Math.random() > accuracy;
  _aimPt.set(tgt.x + (miss ? rr2(-1.6, 1.6) : 0), tgt.y + (onFoot ? 1.15 : 0.8) + (miss ? rr2(-0.5, 0.9) : 0), tgt.z + (miss ? rr2(-1.6, 1.6) : 0));
  _d.subVectors(_aimPt, _o).normalize();
  const h = rayHit(_o, _d, 80, p, null);
  muzzleFlash(_o, false);
  addTracer(_o, h.point);
  if (h.kind === "wall" || h.kind === "ground") bulletHole(h, _d);
  sfxImpact(h.kind, h.point);
  if (h.kind === "player") playerHurt(dmg, p.pos.x, p.pos.z);
  else if (h.kind === "veh" && h.obj === car && session.mode !== "foot") {
    damageVehicle(car, dmg * 0.07, h.point.x, h.point.z);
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
    case "strike": if (p.fsT <= 0) setFs(p, "recover", rr2(0.3, 0.55)); break;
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
export function copShoot(p, d, dt) {
  p.cool = (p.cool || 0) - dt;
  const tgt = session.mode === "foot" ? player.pos : car.pos;
  if (p.cool <= 0 && d < 46 && hasLOS(p.pos, tgt)) {
    // a tree, pole, parked car or wall in the way: don't waste the shot, step out for a clear line (updateCop)
    _lofO.set(p.pos.x + Math.sin(p.heading) * 0.5, p.pos.y + 1.4, p.pos.z + Math.cos(p.heading) * 0.5);
    _lofD.set(tgt.x - _lofO.x, tgt.y + (session.mode === "foot" ? 1.15 : 0.8) - _lofO.y, tgt.z - _lofO.z);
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
          _lofD.set(tgt.x - _lofO.x, tgt.y + (session.mode === "foot" ? 1.15 : 0.8) - _lofO.y, tgt.z - _lofO.z);
          const L2 = _lofD.length(); _lofD.divideScalar(L2 || 1);
          const h2 = rayHit(_lofO, _lofD, L2, p, null);
          if (!(h2.kind === "wall" && h2.t < L2 - 1)) { p.peek = { x, z }; break; }
        }
      }
      return;
    }
    p.peek = null;
    p.cool = rr2(1.4, 2.3);
    const mv = session.mode === "foot" ? player.vel.length() : car.vel.length();
    npcFire(p, 4, THREE.MathUtils.clamp(0.3 - d * 0.005 - mv * 0.04, 0.05, 0.3));   // they fire from further back; moving targets are hard to hit
    p.shootT = 0.4;
  }
}

const _lofO = new THREE.Vector3(), _lofD = new THREE.Vector3();
// side offset, forward offset (m) to try when an officer's shot is blocked
const PEEK = [[3, 0], [-3, 0], [5, 0], [-5, 0], [3, -2], [-3, -2], [8, 0], [-8, 0]];
export function init() {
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
      let bi, bj;
      do { bi = Math.floor(prnd() * N); bj = Math.floor(prnd() * N); } while (zoneOf(bi, bj) === "garage" || zoneOf(bi, bj) === "racehq" || zoneOf(bi, bj) === "police" || zoneOf(bi, bj) === "precinct" || zoneOf(bi, bj) === "style");
      const k = Math.floor(prnd() * 4);
      const p = cornerPos(bi, bj, k, new THREE.Vector3());
      p.x += (k === 0 || k === 3 ? 1 : -1) * 6; // a few steps along the sidewalk from the corner
      if (i === 0) p.set(-8.4, 0, -108);     // one health right by spawn
      if (i >= 14 && i < 21) p.set(NEAR[i - 14][0], 0, NEAR[i - 14][1]);   // one of each weapon a short walk away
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
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
      ring.position.y = -0.85;
      g.add(ring);
      g.position.set(p.x, 0.95, p.z);
      scene.add(g);
      pickups.push({ kind, g, pos: g.position, t: 0, col: PCOL[kind] });
    });
  }
}
