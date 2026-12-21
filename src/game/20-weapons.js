// pickups, weapon select/wheel, helicopter minigun + homing missiles, per-frame combat (firing, reload)
// 36.2: the carry limit (carry-limit.js) runs here each frame; street pickups whose slot is taken ask to swap; the
// wheel's state lists the six carry slots (carrySlots)
import * as THREE from "three";
import { hexCss } from "../config.js";
import { ui } from "./ctx.js";
import { camera, mount, net, remoteTargets, remoteVehs } from "./00-scene.js";
import { car, vehicles } from "./04-vehicles.js";
import { player, session, vLocalToWorld } from "./05-player.js";
import { keys } from "./06-skids-input.js";
import { moveYaw } from "./move-yaw.js";
import { rr2, traffic } from "./07-traffic.js";
import { peds } from "./08-peds.js";
import { camShake, fireRocket, set_camShake, set_warmFrames, simNow, warmFrames } from "./10-damage-explosions.js";
import { liveHelis } from "./13-police-heli-hq.js";
import { flash, overlayT } from "./14-law-loop.js";
import { HELI_W, LOCK, WEAPONS, WI, _aimPt, aimPoint, _d, _o, _rh, addTracer, applyHit, bulletHole, canTarget, curW, findAuto, findLock, godOn, maxHP, gunModels, hw, mouse, mouseLocked, muzzleFlash, pl, rayHit, raycaster, scoped, set_scoped, set_wheelHeli, shotsHeard, updateFx, wheelHeli, wheelVec } from "./18-combat-core.js";
import { ejectBrass, pickups, playerFire, updateMelee } from "./19-melee-npc.js";
import { riding } from "./25-passengers.js";
import { set_raceLock } from "./26-race-core.js";
import { bestTyre } from "./30-race-tyres.js";
import { STANCE, standUp, stanceDrop, stanceLow } from "./stance.js";
import { findLedge, startClimb } from "./climb.js";
import { stepGunShop } from "./gunshop.js";
import { stepLocker } from "./locker.js";   // 36.3
import { airFire, aimYaw, bestOneHanded, handling, handsOf, inArc, isOneHanded, skydive, skyGun } from "./handed.js";
import { driveGunUp } from "./driveby.js";
import { actBlocks, actCur } from "./activity.js";
import { SLOT_NAME, carryOrder, finishSwap, handShows, loadout, slotKey, slotOf, startSwap, swapPose, swapState, syncLoadout, updateCarry } from "./holsters.js";
import { buildWeapon, gunGroup, gunMat, woodMat } from "./18-combat-core.js";
import { scene } from "./00-scene.js";
import { dropArms, dropToGround, holdingHeldOnly, stepDrops } from "./weapon-drop.js";
import { CARRY_NAME, CARRY_SLOTS, carryBlocker, carrySlot, enforceCarry, inSlot, setCarryOffer } from "./carry-limit.js";   // 36.2 one weapon per slot
import { carryOpen, closeCarry } from "./carry-panel.js";
const COURSE_JUMP = 6;   // m/s: the fastest run-up a jump keeps on the obstacle course (walking is 5.3)

// state owned by this file
export let heliGun, wheelOpen, wheelState, _hgP, _hgN;

export function updatePickups(dt) {
  let offer = null;
  for (const pk of pickups) {
    if (pk.t > 0) { pk.t -= dt; if (pk.t <= 0) pk.g.visible = true; continue; }
    pk.g.rotation.y += dt * 2;
    pk.g.position.y = (pk.y0 || 0) + 0.95 + Math.sin(simNow * 2.5 + pk.pos.x) * 0.12;   // y0: the ground under it (stage 27 new map)
    const from = session.mode === "foot" ? player.pos : session.mode === "drive" ? car.pos : null;
    if (!from || Math.hypot(from.x - pk.pos.x, from.z - pk.pos.z) > (session.mode === "foot" ? 1.3 : 2.4)) { pk.told = false; continue; }
    let msg = null;
    if (pk.kind === "health") { if (pl.hp >= maxHP()) continue; pl.hp = Math.min(maxHP(), pl.hp + maxHP() / 2); msg = "+ HEALTH"; }
    else if (pk.kind === "armor") { if (pl.armor >= 100) continue; pl.armor = Math.min(100, pl.armor + 50); msg = "+ ARMOR"; }
    else {
      const w = WEAPONS[WI[pk.kind]], inv = pl.inv[pk.kind];
      const fresh = !inv.owned;
      if (w.melee && !fresh) continue;
      // 36.2 (signed in): its slot holds another weapon. On foot it asks (E swaps, walking away keeps yours); from a
      // car it is left where it is. Never taken on its own.
      const old = fresh && carryBlocker(pk.kind);
      if (old) {
        if (session.mode === "foot") { if (!offer) offer = { id: pk.kind, old, accept: () => swapPickup(pk, old) }; }
        else if (!pk.told) { pk.told = true; flash(`${CARRY_NAME[carrySlot(pk.kind)]} SLOT TAKEN: ${w.name} LEFT`, "#ffd27a", 1.2); }
        continue;
      }
      inv.owned = true;
      if (!w.melee) inv.res += w.mag * 3;
      if (fresh) { if (!w.melee) inv.mag = w.mag; selectWeapon(WI[pk.kind]); syncLoadout(pl, curW().id, simNow); }
      const s = fresh && slotOf(loadout(pl), pk.kind);
      msg = (fresh ? "NEW: " : "+ AMMO: ") + w.name + (s ? "  ·  " + SLOT_NAME[s] : "");
    }
    pk.g.visible = false; pk.t = 45;
    flash(msg, hexCss(pk.col), 1.3);
  }
  setCarryOffer(offer);
}
// 36.2: E on a street pickup whose slot is taken: yours goes on the ground, the pickup's gun comes into your hand
function swapPickup(pk, old) {
  const w = WEAPONS[WI[pk.kind]], inv = pl.inv[pk.kind], ow = WEAPONS[WI[old]];
  if (pk.t > 0 || inv.owned || !pl.inv[old] || !pl.inv[old].owned || session.mode !== "foot") return false;
  if (Math.hypot(player.pos.x - pk.pos.x, player.pos.z - pk.pos.z) > 1.6) return false;
  dropToGround(old);
  inv.owned = true;
  if (!w.melee) { inv.res += w.mag * 3; inv.mag = w.mag; }
  selectWeapon(WI[pk.kind]); syncLoadout(pl, curW().id, simNow);
  pk.g.visible = false; pk.t = 45;
  flash(`SWAPPED: ${w.name} IN, ${ow.name} LEFT ON THE GROUND`, hexCss(pk.col), 1.4);
  return true;
}
function practicing() {
  const a = actCur();
  return a?.def.practiceShot && a.phase !== "lobby";
}
export function selectWeapon(i) {
  if (practicing() && i !== WI.pistol) return;
  if (heliGun()) { if (i >= 0 && i < HELI_W.length && i !== hw.sel) { hw.sel = i; hw.cool = 0.25; hw.lock = hw.cand = null; hw.lockT = 0; } return; }
  if (i < 0 || i >= WEAPONS.length || !pl.inv[WEAPONS[i].id].owned || i === pl.wi) return;
  // R15.7: the bat (and the axe) have no place on the body: drop it (B) to use anything else
  if (!godOn() && holdingHeldOnly()) { flash("DROP THE " + WEAPONS[pl.wi].name + " FIRST (B)", "#ffd27a", 1.1); return; }
  // stage 14.6 / 14.8: skydiving (freefall or under a canopy) leaves one hand free, so only one-handed guns
  if (session.mode === "foot" && skydive(player.air) && handsOf(WEAPONS[i]) === 2) { flash(player.air.chute ? "ONE-HANDED WEAPONS ONLY UNDER THE CANOPY" : "ONE-HANDED WEAPONS ONLY WHILE SKYDIVING", "#ffd27a", 1.2); return; }
  const prev = WEAPONS[pl.wi].id;
  if (i !== WI.fists && i !== WI.bat) pl.lastGun = WEAPONS[i].id;
  pl.prevWi = pl.wi;
  pl.wi = i; pl.reloadT = 0; pl.cool = handling(WEAPONS[i]).swap; pl.atk = null; pl.lock = null;   // two-handed guns take longer to bring round
  // R15: on your feet the gun hand puts the old gun away and takes the new one from where you carry it (holsters.js)
  syncLoadout(pl, WEAPONS[i].id, simNow);   // a gun you weren't carrying takes its place first
  if (swapOk()) { const T = startSwap(loadout(pl), prev, WEAPONS[i].id); if (T > 0) pl.cool = Math.max(pl.cool, T); }
  else finishSwap();
  if (isOneHanded(WEAPONS[i])) pl.oneLast = WEAPONS[i].id;
  const inv = pl.inv[WEAPONS[i].id];
  if (!WEAPONS[i].melee && inv.mag <= 0 && inv.res > 0) pl.reloadT = WEAPONS[i].reload;
}
// R15: no wheel. Q and the mouse wheel go through what you carry (fists, right holster, left holster, shoulder, back,
// bat); 1-6 pick those directly; TAB swaps back to the weapon you had before. A helicopter's guns go round the same way.
export function cycleWeapon(dir = 1) {
  if (heliGun()) { selectWeapon((hw.sel + (dir < 0 ? HELI_W.length - 1 : 1)) % HELI_W.length); return; }
  const order = godOn() ? WEAPONS.map((_, i) => i) : carryOrder(pl), n = order.length;
  const at = Math.max(0, order.indexOf(pl.wi));
  for (let k = 1; k <= n; k++) {
    const i = order[(at + dir * k + n * 4) % n];
    if (pl.inv[WEAPONS[i].id].owned && !(session.mode === "foot" && skydive(player.air) && handsOf(WEAPONS[i]) === 2)) { selectWeapon(i); return; }
  }
}
export function selectKey(n) {
  if (heliGun()) { selectWeapon(n); return; }
  const i = slotKey(pl, n);
  if (i >= 0) selectWeapon(i);
}
export function openWheel() {   // TAB: back to the weapon you held before (a quick swap)
  if (overlayT > 0 || !(session.mode === "foot" || session.mode === "drive")) return;
  if (heliGun()) { cycleWeapon(1); return; }
  const b = pl.prevWi;
  if (b != null && b !== pl.wi && pl.inv[WEAPONS[b].id].owned) selectWeapon(b);
  else cycleWeapon(1);
}
export function closeWheel(pick) {
  if (!wheelOpen) return;
  wheelOpen = false;
  const i = pick != null ? pick : ui.wheelSel.current;
  if (i != null) selectWeapon(i);
  ui.setWheel(null);
}
export function heliAim(out) {
  _hgN.set((mouse.x / mount.clientWidth) * 2 - 1, -(mouse.y / mount.clientHeight) * 2 + 1);
  raycaster.setFromCamera(_hgN, camera);
  return out.copy(rayHit(raycaster.ray.origin, raycaster.ray.direction, 320, "player", car).point);
}
// 36.2: the six carry slots, each with what it holds: { slot, label, wi (weapon number, -1 empty), name, owned, mag,
// res, melee, more (how many others share it: a guest or under iamgod carries more than one) }. An empty melee slot
// shows your fists (always with you).
export function carrySlots() {
  return CARRY_SLOTS.map((slot) => {
    const ids = inSlot(slot), held = WEAPONS[pl.wi] && WEAPONS[pl.wi].id;
    const id = ids.includes(held) ? held : ids[0] || (slot === "melee" ? "fists" : null);
    const w = id ? WEAPONS[WI[id]] : null, inv = id ? pl.inv[id] : null;
    return { slot, label: CARRY_NAME[slot], wi: w ? WI[id] : -1, name: w ? w.name : "EMPTY", owned: !!w, mag: inv ? inv.mag : 0, res: inv ? inv.res : 0,
      melee: !!(w && w.melee), more: Math.max(0, ids.length - 1) };
  });
}
// ---- missile lock (helicopter missiles and the rocket launcher)
// Only a target held inside a small window round the crosshair, in range and in clear view, can lock: hold it there
// for LOCK.time (ring turns yellow, then red when locked). Fire without a lock and the rocket flies straight.
let _scanY = 0;
const _lo = new THREE.Vector3(), _ld = new THREE.Vector3();
export function lockScan(from, skipVeh, minR, maxR) {
  const W = mount.clientWidth || 1, H = mount.clientHeight || 1;
  let best = null, bestY = 0, bs = LOCK.win * H;
  const look = (o, yOff) => {
    const pos = o.pos;
    const dx = pos.x - from.x, dy = pos.y + yOff - from.y, dz = pos.z - from.z;
    if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) return;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < minR * minR || d2 > maxR * maxR) return;
    _hgP.set(pos.x, pos.y + yOff, pos.z).project(camera);
    if (_hgP.z > 1 || _hgP.z < -1) return;
    const sc = Math.hypot((_hgP.x * 0.5 + 0.5) * W - mouse.x, (-_hgP.y * 0.5 + 0.5) * H - mouse.y);
    if (sc < bs) { bs = sc; best = o; bestY = yOff; }
  };
  for (const t of traffic) if (t.mode !== "off" && !t.wreck) look(t, 0.8);
  for (const v of vehicles) if (v !== car && v !== skipVeh && !v.wreck && v.group.visible) look(v, 0.9);
  for (const v of remoteVehs) if (v !== skipVeh && !v.wreck) look(v, 0.9);
  for (const p of peds) if (canTarget(p)) look(p, 1);
  for (const p of remoteTargets) if (p.state !== "down") look(p, 1);
  for (const h of liveHelis()) look(h, 0);
  // in clear view: no building or the ground between you and it
  if (best) {
    _ld.set(best.pos.x - from.x, best.pos.y + bestY - from.y, best.pos.z - from.z);
    const L = _ld.length(); _ld.divideScalar(L || 1);
    const h = rayHit(_lo.copy(from), _ld, L, "player", skipVeh || null);
    if ((h.kind === "wall" || h.kind === "ground") && h.t < L - 1.5) best = null;
  }
  _scanY = bestY;
  return best;
}
const gone = (o) => !o || o.wreck || o.mode === "off" || o.ko || o.state === "down" || o.dead;
export function updateLock(dt, on, from, skipVeh, minR, maxR) {
  if (!on || !mouse.in) { hw.cand = hw.lock = null; hw.lockT = 0; hw.lost = 0; return; }
  if (gone(hw.cand)) { hw.cand = null; hw.lockT = 0; hw.lost = 0; }
  const c = lockScan(from, skipVeh, minR, maxR);
  if (c && c === hw.cand) { hw.lockT += dt; hw.lost = 0; hw.candY = _scanY; }
  else if (!c && hw.cand && hw.lost < LOCK.grace) hw.lost += dt;   // slipped out of the window for a moment
  else { hw.cand = c; hw.candY = _scanY; hw.lockT = 0; hw.lost = 0; }
  hw.lock = hw.cand && hw.lockT >= LOCK.time && hw.lost === 0 ? hw.cand : null;
  hw.lockY = hw.candY;
}
// where a rocket launcher's shot starts (for the lock's range and line of sight)
const _rf = new THREE.Vector3();
function rpgFrom() {
  if (session.mode === "foot" || riding) return _rf.set(player.pos.x, player.pos.y + 1.42 - (riding ? 0 : stanceDrop()), player.pos.z);
  return _rf.set(car.pos.x, car.pos.y + car.bodyY + 0.75, car.pos.z);
}
export function updateHeliGuns(dt) {
  hw.cool -= dt;
  if (!heliGun()) { hw.spin = Math.max(0, hw.spin - dt * 2); return; }   // (the rocket launcher keeps its own lock)
  const want = !wheelOpen && (mouse.l || keys.atk);
  if (hw.sel === 0) {   // minigun: spins up, then a stream of rounds
    updateLock(dt, false);
    hw.spin = want ? Math.min(1, hw.spin + dt * 3) : Math.max(0, hw.spin - dt * 1.5);
    if (want && hw.spin > 0.3 && hw.cool <= 0) {
      hw.cool = 1 / (9 + 9 * hw.spin);
      vLocalToWorld(car, 0, car.halfL * 0.62, _o); _o.y = car.pos.y + car.bodyY + 0.2;
      heliAim(_aimPt);
      _d.subVectors(_aimPt, _o).normalize();
      _d.x += rr2(-0.016, 0.016); _d.y += rr2(-0.01, 0.01); _d.z += rr2(-0.016, 0.016); _d.normalize();
      const h = rayHit(_o, _d, 320, "player", car);
      addTracer(_o, h.point);
      const k = h.kind;
      applyHit(h, 16, _d, true);
      if (k === "wall" || k === "ground") bulletHole(_rh, _d);
      if (k === "ped" || k === "veh" || k === "traffic" || k === "pheli") pl.hitMark = 0.1;
      muzzleFlash(_o, false, "minigun");
      pl.recoil = 0.25; set_camShake(Math.max(camShake, 0.05));
      shotsHeard(_o.x, _o.z, true);
    }
    return;
  }
  // homing missiles: hold a target inside the small window round the crosshair to lock it (updateLock)
  hw.spin = 0;
  vLocalToWorld(car, 0, 0.5, _o); _o.y = car.pos.y + car.bodyY + 0.1;
  updateLock(dt, true, _o, car, 8, 200);
  if (want && hw.cool <= 0) {
    hw.cool = 0.85; hw.side = -hw.side;
    vLocalToWorld(car, hw.side * 1.3, 0.5, _o); _o.y = car.pos.y + car.bodyY + 0.1;
    let tg = null;
    if (hw.lock) {
      const o = hw.lock, y = hw.lockY;
      tg = () => (o.wreck || o.mode === "off" || o.ko || o.state === "down" ? null : _hgP.set(o.pos.x, o.pos.y + y, o.pos.z));
      _aimPt.set(o.pos.x, o.pos.y + y, o.pos.z);
    } else heliAim(_aimPt);
    _d.subVectors(_aimPt, _o).normalize();
    fireRocket(_o, _d, car, tg, 64, 4);
    shotsHeard(_o.x, _o.z, true);
    set_camShake(Math.max(camShake, 0.12));
  }
}
// ---- per-frame combat
export function updateCombat(dt) {
  updateFx(dt);
  updatePickups(dt);
  stepDrops(dt);   // R15.7 things dropped on the ground (weapon-drop.js)
  if (carryOpen && session.mode !== "foot") closeCarry();
  stepGunShop(dt, simNow);   // P7: gun shop ring + menu guard, cop ammo drops (gunshop.js)
  stepLocker();   // 36.3: weapon lockers beside your homes' doors (locker.js; signed in only)
  // 36.2 (signed in): one weapon per slot. Over it (iamgod or a minigame just ended, the respawn kit, a load) the extra
  // ones are put away: say so only for guns you had for a while, not the kit's or a load's
  const trimmed = enforceCarry(simNow);
  if (trimmed) {
    const told = trimmed.filter((x) => x.age > 1);
    if (told.length) flash("ONE WEAPON PER SLOT · " + told.map((x) => WEAPONS[WI[x.id]].name + (x.stowed ? " PUT AWAY" : " GONE")).join(", "), "#ffd27a", 1.8);
  }
  // R15: two handguns and two long guns carried at most (holsters.js); the gun in your hand always has its place
  syncLoadout(pl, curW().id, simNow);
  let w = curW();
  const onFoot = session.mode === "foot";
  pl.cool -= dt; pl.aimT = Math.max(0, pl.aimT - dt); pl.comboT -= dt; pl.guardT -= dt;
  pl.recoil *= Math.exp(-(w.rec || 12) * dt); pl.hitMark = Math.max(0, pl.hitMark - dt); pl.hitKill = Math.max(0, (pl.hitKill || 0) - dt);   // heavy guns settle slower
  if (pl.ejectT > 0) { pl.ejectT -= dt; if (pl.ejectT <= 0 && !w.melee && onFoot) ejectBrass(false); }   // pump / bolt worked
  // a reload starting: the empty mag drops out (the revolver dumps its cylinder) (stage 14.3)
  const reloading = pl.reloadT > 0 && !w.melee;
  if (reloading && !pl.reloadWas && onFoot) {
    pl.reloadLen = pl.reloadT;
    if (w.id === "revolver") for (let i = 0; i < 6; i++) ejectBrass(false);
    else if (w.id !== "shotgun" && w.id !== "rpg") ejectBrass(true);
  }
  pl.reloadWas = reloading;
  pl.flash *= Math.exp(-2.2 * dt);
  pl.react = Math.max(0, pl.react - dt);
  if (pl.staggerT > 0) pl.staggerT -= dt;
  pl.dodgeT = Math.max(0, pl.dodgeT - dt); pl.dodgeCD -= dt;
  // stamina: sprinting drains it, a moment's rest refills it; empty = a short breather before you can sprint again
  if (pl.sprint && player.animSpeed > 3) { pl.stam = Math.max(0, pl.stam - dt / 7); pl.stamT = 0.9; if (pl.stam <= 0) pl.stamOut = 1.6; }
  else { pl.stamT -= dt; if (pl.stamT <= 0) pl.stam = Math.min(1, pl.stam + dt / 4.5); }
  pl.stamOut = Math.max(0, (pl.stamOut || 0) - dt);
  if (godOn()) { pl.stam = 1; pl.stamOut = 0; pl.reloadT = 0; if (!w.melee) pl.inv[w.id].mag = w.mag; }
  pl.recoilCam *= Math.exp(-9 * dt);
  pl.hurtT += dt;
  if (pl.hurtT > 5 && pl.hp < maxHP() / 2 && pl.hp > 0) pl.hp = Math.min(maxHP() / 2, pl.hp + maxHP() * .02 * dt);   // walk it off, up to half
  if (pl.reloadT > 0 && !w.melee) {
    pl.reloadT -= dt;
    if (pl.reloadT <= 0) {
      const inv = pl.inv[w.id];
      const take = Math.min(w.mag - inv.mag, inv.res);
      inv.mag += take; inv.res -= take;
    }
  }
  // SPACE on foot: jump (keeps your run-up)
  let stoodUp = false;
  if (onFoot && keys.hb && !pl.hbPrev && stanceLow()) { standUp(); stoodUp = true; }   // crouched or prone: SPACE gets you back up first
  if (!stoodUp && onFoot && keys.hb && !pl.hbPrev && player.down <= 0 && overlayT <= 0 && !player.air && !player.climb && pl.dodgeT <= 0 && !riding) {
    // stage 14.5: facing something climbable, SPACE climbs it (step up, vault, mantle or jump-and-grab)
    const L = findLedge(player.pos, player.heading, Math.hypot(player.vel.x, player.vel.z), false);
    if (L) { startClimb(player, L, Math.hypot(player.vel.x, player.vel.z)); pl.onObj = null; }
  }
  // obstacle course (pl.course, set by mg-obstacle.js while you run it): a jump pressed just after you stepped off an
  // edge still counts (0.15 s), and the run-up is capped so a sprint jump lands on the next platform, not past it
  const coyote = pl.course && player.air && player.air.walkOff && player.air.t < 0.55;
  if (!stoodUp && onFoot && keys.hb && !pl.hbPrev && player.down <= 0 && overlayT <= 0 && (!player.air || coyote) && !player.climb && pl.dodgeT <= 0 && !riding) {
    const ov = pl.onObj && pl.onObj.vel ? pl.onObj.vel : null;
    let jx = player.vel.x, jz = player.vel.z;
    if (pl.course) { const hs = Math.hypot(jx, jz); if (hs > COURSE_JUMP) { jx *= COURSE_JUMP / hs; jz *= COURSE_JUMP / hs; } }
    player.air = { vx: jx + (ov ? ov.x : 0), vz: jz + (ov ? ov.z : 0), vy: 6.3, chute: false, t: 0, hbPrev: true, openT: 0, noChute: true, jump: true, course: !!pl.course };
    pl.onObj = null;
    player.pos.y += 0.05;
  }
  // double-tap SHIFT: dash (a quick burst in the way you're moving) that slips punches
  if (onFoot && pl.dashReq && !stanceLow() && pl.dodgeCD <= 0 && player.down <= 0 && overlayT <= 0 && !player.air && !riding) {
    const cyaw = moveYaw(player.pos);
    const ix = (keys.r ? 1 : 0) - (keys.l ? 1 : 0), iz = (keys.f ? 1 : 0) - (keys.b ? 1 : 0);
    let dx, dz;
    if (ix || iz) { const c = Math.cos(cyaw), sn = Math.sin(cyaw); dx = sn * iz - c * ix; dz = c * iz + sn * ix; }
    else { dx = Math.sin(player.heading); dz = Math.cos(player.heading); }
    const L = Math.hypot(dx, dz) || 1;
    pl.dvx = (dx / L) * 13; pl.dvz = (dz / L) * 13;
    pl.dodgeT = 0.38; pl.dodgeCD = 0.6; pl.atk = null; pl.guardT = Math.max(pl.guardT, 2);
  }
  pl.dashReq = false;
  pl.hbPrev = keys.hb;
  // stage 14.6 / 14.8: a two-handed weapon goes on your back while you skydive (your best one-handed gun comes out), and
  // comes back when you land. A jump or a short drop keeps whatever you hold.
  if (onFoot && skydive(player.air)) {
    if (handsOf(w) === 2 && pl.canopyPrev == null) {
      const i = bestOneHanded(pl, WEAPONS, WI);
      pl.canopyPrev = pl.wi;
      pl.wi = i >= 0 ? i : WI.fists; pl.reloadT = 0; pl.cool = 0.3; pl.lock = null; pl.atk = null;
      const why = player.air.chute ? "ONE HAND ON THE TOGGLES" : "ONE HAND FREE IN FREEFALL";
      flash(i >= 0 ? WEAPONS[i].name + " OUT: " + why : why, "#ffd27a", 1.4);
    }
  } else if (pl.canopyPrev != null && !player.air) {
    const back = pl.canopyPrev; pl.canopyPrev = null;
    if (pl.inv[WEAPONS[back].id].owned && back !== pl.wi) { pl.wi = back; pl.reloadT = 0; pl.cool = handling(WEAPONS[back]).swap; pl.lock = null; }
  }
  // P4: one hand stays on the wheel, so behind the wheel a two-handed gun is swapped for your best one-handed one
  // (and handed back when you get out). Picking a two-handed gun while you drive saves it for later the same way.
  const wheelHand = session.mode === "drive" && !car.isHeli && !car.isTank;
  if (wheelHand && !w.melee && handsOf(w) === 2) {
    const i = bestOneHanded(pl, WEAPONS, WI);
    pl.drivePrev = pl.wi;
    pl.wi = i >= 0 ? i : WI.fists; pl.reloadT = 0; pl.cool = 0.3; pl.lock = null; pl.aimT = 0;
    flash(i >= 0 ? WEAPONS[i].name + " OUT: ONE HAND ON THE WHEEL" : "ONE HAND ON THE WHEEL: NO PISTOL OR SMG", "#ffd27a", 1.4);
  } else if (pl.drivePrev != null && onFoot && !riding) {
    const back = pl.drivePrev; pl.drivePrev = null;
    if (pl.inv[WEAPONS[back].id].owned && back !== pl.wi && pl.canopyPrev == null) { pl.wi = back; pl.reloadT = 0; pl.cool = handling(WEAPONS[back]).swap; pl.lock = null; }
  }
  w = curW();
  const canopy = onFoot && skyGun(player.air) && isOneHanded(w);   // one hand free in freefall or under the canopy
  // stage 14.8: guns work in a jump or a drop too (fists and the bat wait for the ground)
  const canAct = !riding?.board && overlayT <= 0 && !wheelOpen && (onFoot ? player.down <= 0 && pl.dodgeT <= 0.1 && airFire(player.air, w) && !player.climb : session.mode === "drive" && !w.melee && !car.isHeli && !car.isTank);   // (stage 25: in a tank you fire its cannon, tank.js)
  // stay in a fighting stance while someone is squaring up to you
  if (onFoot && w.melee) for (const p of peds)
    if (p.state === "fight" && !p.armed && Math.abs(p.pos.x - player.pos.x) < 6 && Math.abs(p.pos.z - player.pos.z) < 6) { pl.guardT = Math.max(pl.guardT, 1); break; }

  // rocket launcher: lock on by holding a target in the window round the crosshair
  if (!heliGun()) updateLock(dt, !!w.rocket && canAct && !scoped, rpgFrom(), riding ? (net.peers.get(riding.id) || {}).veh : onFoot ? null : car, 8, 180);
  if (w.melee) {
    pl.lock = null;
    if (onFoot) updateMelee(dt, canAct); else { pl.atk = null; pl.block = false; }
  } else {
    pl.atk = null; pl.block = false;
    // sticky auto-aim: fire (LMB / F) locks the best target and holds it; RMB picks the one under the cursor
    const wantFire = canAct && (onFoot ? mouse.l : mouse.l && mouse.r) || (canAct && keys.atk), manual = canAct && mouse.r;
    if (wantFire && !pl.fireWas) pl.threatOnly = false;   // a fresh trigger pull may pick anyone ahead
    pl.fireWas = wantFire;
    if (pl.lock) {
      const lp = pl.lock.ped, from = onFoot ? player.pos : car.pos;
      // target down: keep holding and it only moves on to people still fighting you
      if (!canTarget(lp) || Math.hypot(lp.pos.x - from.x, lp.pos.z - from.z) > w.range * 1.2) { pl.lock = null; pl.lockGone = 0.22; pl.threatOnly = true; }
    }
    pl.lockGone -= dt; pl.manualT -= dt; pl.lockHold -= dt;
    const auto = ui.cfgRef.current.autoAim && !practicing();
    if (!auto || w.rocket) pl.lock = null;   // free aim: bullets go where the crosshair points (rockets have the missile lock instead)
    else {
      if (manual && mouse.in && pl.manualT <= 0 && !mouseLocked) { pl.manualT = 0.2; const m = findLock(true); if (m) pl.lock = m; }
      if ((wantFire || manual) && !pl.lock && pl.lockGone <= 0) pl.lock = findAuto(Math.min(w.range, 75), false, pl.threatOnly);
    }
    if (session.mode === "drive" && car.racing) {
      pl.lock = null;
      set_raceLock(auto && (manual || wantFire) && canAct ? bestTyre() : null);
    } else set_raceLock(null);
    if (wantFire || manual) pl.lockHold = 1.2;
    if (pl.lockHold <= 0) pl.lock = null;
    if (!auto) pl.lockHold = 0;
    if ((onFoot || (wheelHand && isOneHanded(w))) && (wantFire || manual || pl.lock)) pl.aimT = 0.6;   // P4: the driver aims too
    // skydiving you can turn your arm (and shoulders) round to about 115° either side, not behind you
    const arcOk = !canopy || !wantFire || inArc(aimYaw(player.pos, player.heading, aimPoint(_aimPt)));
    if (wantFire && pl.cool <= 0 && arcOk) {
      pl.cool = 1 / w.rate;
      playerFire();
      if (!w.auto) { mouse.l = false; if (keys.atk) pl.cool = Math.max(pl.cool, 0.3); }
    }
  }
  set_scoped(onFoot && w.id === "sniper" && mouse.r && canAct && pl.reloadT <= 0);
  if (scoped) pl.lock = null;   // through the scope it's all you
  // show the right weapon in your hand (R15: mid-swap, the one the hand holds right now); the rest on the body
  if (!swapOk()) finishSwap();
  const up = onFoot || driveGunUp(), shown = handShows(w.id);
  gunModels.forEach((g, i) => { if (g) g.visible = (WEAPONS[i].id === shown && up) || warmFrames > 0; });
  const pack = player.rig.chutePack && player.rig.chutePack.visible;
  updateCarry(player.rig, loadout(pl), up ? shown : null, !onFoot || !!pack, dt, { seated: !onFoot, level: onFoot ? STANCE.p : 0 });
  if (warmFrames > 0) set_warmFrames(warmFrames - 1);
  updateHeliGuns(dt);
  if (gunModels[WI.rpg]) gunModels[WI.rpg].userData.warhead.visible = pl.inv.rpg.mag > 0 && pl.reloadT <= 0;
}

// a swap is shown as a motion only on your feet, upright and free
function swapOk() {
  return session.mode === "foot" && !player.air && !(player.down > 0) && !player.tumble && !player.climb && !player.attached && overlayT <= 0;
}
// the arms' part of a swap, after the pose is set for the frame (35b-step-people blendPose); the gun the left hand
// carries across to the gun hand is its own model, kept here
let _tmp = null;
const _tmpG = {};
export const swapTmp = () => _tmp;
export function swapArms(rig, dt) {
  if (!_tmp) { _tmp = new THREE.Group(); _tmp.visible = false; scene.add(_tmp); }
  const id = swapState.on ? swapState.tmp : null;
  for (const k in _tmpG) _tmpG[k].visible = k === id;
  if (id && !_tmpG[id]) { const g = buildWeapon(WEAPONS[WI[id]], gunMat, woodMat); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); _tmp.add(g); _tmpG[id] = g; }
  swapPose(rig, dt, gunGroup, _tmp);
  dropArms(rig, dt);   // R15.7 the let-go after a drop, the crouch and reach of a pick-up
}
export function init() {
  heliGun = () => session.mode === "drive" && car.isHeli && !riding && overlayT <= 0 && !car.wreck && !actBlocks("Weapons");   // (stage 22: no heli guns in a minigame that turns weapons off)
  // ---- weapon wheel (hold TAB): time slows while you pick
  wheelOpen = false;
  wheelState = () => heliGun() ? ({
    items: HELI_W.map((w) => ({ name: w.name, owned: true, txt: "∞" })), cur: hw.sel,
  }) : ({
    items: WEAPONS.map((w) => ({ name: w.name, owned: pl.inv[w.id].owned, mag: pl.inv[w.id].mag, res: pl.inv[w.id].res, melee: !!w.melee })),
    cur: pl.wi,
    slots: carrySlots(),   // 36.2: the six slots (WeaponWheel.jsx draws these; items stays by weapon number for the menu)
  });
  // ---- helicopter weapons: a nose minigun and homing missiles off the side pylons
  _hgP = new THREE.Vector3(), _hgN = new THREE.Vector2();
}
