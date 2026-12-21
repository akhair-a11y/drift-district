import { roadblockAlert } from "./getaway.js";
// busted/wasted, per-frame law update (evading, respray, cheat star fade)
import { clearArmy, updateArmy } from "./army-response.js";
import { clearGuard, updateGuard } from "./coast-guard.js";
import { ui } from "./ctx.js";
import { car, disposeVehicle, ownCar, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { resetCar } from "./06-skids-input.js";
import { focusPos, inView } from "./07-traffic.js";
import { peds, rejoinWalk } from "./08-peds.js";
import { repairVehicle, simNow } from "./10-damage-explosions.js";
import { PURSUIT, REPORT_CHANCE, STAR_COPS, STAR_HEAT, addHeat, law } from "./11-wanted.js";
import { hiddenDiver } from "./cop-targets.js";
import { roadY, wetStep } from "./road-surface.js";
import { NEWMAP } from "./map-mode.js";
import { buildPolice, deployOfficers, sendOfficersHome, spawnPolice } from "./12-police.js";
import { PLIFE, noteSeen, roadblockSpot } from "./police-life.js";   // stage 20.3
import { friendsCopsSee, refreshTargets } from "./cop-targets.js";
import { STATIONS, RESPRAY, SPRAY_COLS, helis, hideHeli, updateHeli, updatePD } from "./13-police-heli-hq.js";
import { START_AMMO, WEAPONS, WI, curW, godOn, maxHP, pl } from "./18-combat-core.js";
import { cashFate, initCash, updateCash } from "./give-cash.js";   // online 33.5: what a death or an arrest costs
import { updateBoards } from "./plaza-screen.js";   // online 40.1: leaderboards (crown, plaza screen)
import { fateWithArms, noFreeKit, stepDeathWeapons } from "./death-weapons.js";   // online 36.4: and what it does to your weapons

// state owned by this file
export let overlayT, msgHideAt, lastFate;
// setters for other files
export function set_overlayT(v) { return (overlayT = v); }

export function flash(text, color, dur) {
  const el = ui.msgRef.current;
  if (!el) return;
  el.textContent = text;
  el.style.color = color;
  el.style.opacity = "1";
  msgHideAt = simNow + dur;
}
export function bigText(text, color) {
  const el = ui.bigRef.current;
  if (el) { el.textContent = text; el.style.color = color; el.style.opacity = "1"; }
  if (ui.mountRef.current) ui.mountRef.current.style.filter = "grayscale(0.85) brightness(0.8)";
}
// 33.5: signed in and in free roam, the server takes its share of Cash (cashFate; guests and minigames: nothing)
// 36.4: the same report carries the weapon rules (death-weapons.js): a death drops the gun in your hand and halves your
// rounds, an arrest takes every gun you carry except melee
export function wasted() { if (overlayT > 0) return; overlayT = 3.4; lastFate = "wasted"; bigText("wasted", "#d6413b"); fateWithArms("death", cashFate); }
export function busted() { if (overlayT > 0) return; overlayT = 3.4; lastFate = "busted"; bigText("busted", "#6aa8ff"); fateWithArms("arrest", cashFate); }
export function clearPolice() {
  clearArmy();
  clearGuard();
  for (const v of vehicles.slice()) if (v.kind === "police" && v !== car && !v.playerCar) disposeVehicle(v);
  for (const p of peds) if (p.cop) { p.cop = false; p.state = "init"; }
  for (const h of helis) { h.landed = false; hideHeli(h); }
}
export function reloadGun() {
  const w = curW();
  if (w.melee || pl.reloadT > 0 || godOn()) return;
  const inv = pl.inv[w.id];
  if (inv.mag < w.mag && inv.res > 0) { pl.reloadT = w.reload; pl.cool = Math.max(pl.cool, 0.1); }
}
export function respawnPlayer() {
  law.stars = 0; law.heat = 0; law.reports.length = 0; law.contact = false;
  clearPolice();
  repairVehicle(ownCar);
  pl.hp = maxHP(); pl.armor = 0; pl.flash = 0; pl.lock = null; pl.reloadT = 0;
  // you always walk out with at least the starting kit (36.4: signed in, in free roam, no free kit or top-up: you keep
  // what you carry, death-weapons.js; guests and minigames as before)
  if (!noFreeKit()) for (const w of WEAPONS) if (START_AMMO[w.id] !== undefined) {   // (R15.7: not the bat: that is off the street only)
    const inv = pl.inv[w.id];
    inv.owned = true;
    if (START_AMMO[w.id] && inv.mag + inv.res < START_AMMO[w.id] / 2) { inv.mag = w.mag; inv.res = Math.round(START_AMMO[w.id] / 2); }
  }
  if (!pl.inv[curW().id].owned) pl.wi = WI.pistol;
  pl.atk = null; pl.block = false; pl.react = 0; pl.kbx = pl.kbz = 0; pl.dodgeT = 0;
  for (const p of peds) if (p.state === "fight") rejoinWalk(p);
  resetCar();
  if (ui.bigRef.current) ui.bigRef.current.style.opacity = "0";
  if (ui.mountRef.current) ui.mountRef.current.style.filter = "none";
}
/* ---------------- per-frame law + order ---------------- */
export function updateLaw(dt) {
  refreshTargets(dt);   // P6: who's wanted right now, me and friends online (cop-targets.js)
  stepDeathWeapons();   // 36.4: the guns you carried before iamgod went on (death-weapons.js)
  // witness reports arrive a few seconds after the crime
  for (let i = law.reports.length - 1; i >= 0; i--)
    if (simNow >= law.reports[i].t) { const r = law.reports.splice(i, 1)[0]; if (Math.random() < REPORT_CHANCE) addHeat(r.h); }
  // with the cheat on, the game gets harder: once you're wanted the stars never fade or clear (dying or getting busted still resets them)
  const god = godOn();
  // heat cools off; while wanted it can't drop below your current stars (lose the cops to clear them)
  if (!god) law.heat = Math.max(STAR_HEAT[law.stars], law.heat - dt * (law.stars ? 2 : 1.5));   // (cheat on: it never cools)
  const marine = updateGuard(dt);
  // keep the right number of units on you
  const units = vehicles.filter((v) => v.kind === "police" && v.ai && v.ai.active && !v.ai.deployed && !v.wreck);
  const armoredSight = updateArmy(dt, units, marine);
  // Remote calls have a much longer drive from the nearest station.
  // Dispatch the first unit promptly, without speeding up the chase.
  if (law.stars > 0 && !law.contact && !units.length && law.spawnT > 1 &&
      STATIONS.every(s => Math.hypot(s.x - focusPos.x, s.z - focusPos.z) > 450)) law.spawnT = 1;
  law.spawnT -= dt;
  const allUnits = vehicles.filter((v) => v.kind === "police" && !v.wreck && v !== car && !v.playerCar).length;
  let dispatched = false;
  if (!(marine & 1) && law.stars > 0 && units.length < STAR_COPS[law.stars] && allUnits < STAR_COPS[law.stars] + 1 && law.spawnT <= 0) { law.spawnT = Math.max(4, 8 - law.stars * 0.8); dispatched = !!spawnPolice(units); }
  // stage 20.3: now and then at 4-5 stars, a cruiser parked across the road ahead of you (within the usual number of units)
  PLIFE.blockT -= dt;
  if (!dispatched && law.stars >= 4 && law.contact && session.mode === "drive" && !car.isHeli && !car.isBoat && !car.airborne && allUnits < STAR_COPS[law.stars] + 1 && PLIFE.blockT <= 0) {
    PLIFE.blockT = 5;
    const sp = roadblockSpot(car.pos, car.vel, focusPos);
    if (sp && (!NEWMAP || !wetStep(sp.x, sp.z)) && !vehicles.some((o) => Math.hypot(o.pos.x - sp.x, o.pos.z - sp.z) < 7)) {
      const v = buildPolice();
      v.pos.set(sp.x, NEWMAP ? roadY(sp.x, sp.z) : 0, sp.z); v.lastGH = v.pos.y; v.heading = sp.h; v.vel.set(0, 0, 0);
      v.group.position.copy(v.pos); v.group.rotation.y = v.heading;
      v.ai.block = true; v.ai.blockT = simNow;
      roadblockAlert(sp.x, sp.z);
      PLIFE.blockT = 45; PLIFE.stats.roadblock++;
    }
  }
  for (const v of vehicles.slice()) {
    if (v.kind !== "police" || v === car || v.playerCar) continue;   // (stage 24: a player cop's cruiser is theirs)
    const d = Math.hypot(v.pos.x - focusPos.x, v.pos.z - focusPos.z);
    const done = v.ai.giveUp || (v.ai.block && (v.ai.blockNear || simNow - v.ai.blockT > 60));   // stage 20.3: gave up on walls / a passed roadblock
    const gone = (d > 280 && (law.stars === 0 || v.wreck || v.ai.deployed)) || d > 700 || ((law.stars === 0 || v.wreck || v.ai.deployed || done) && d > 70 && !inView(v.pos.x, v.pos.z, 200));
    if (gone) { sendOfficersHome(v); disposeVehicle(v); continue; }
    // light bar
    const on = law.stars > 0 && v.ai.active;
    const ph = Math.sin(simNow * 13 + v.ai.phase) > 0;
    v.lbR.color.setHex(0xff2030).multiplyScalar(on && ph ? 3.2 : 0.35);
    v.lbB.color.setHex(0x2060ff).multiplyScalar(on && !ph ? 3.2 : 0.35);
    // close enough and you're on foot or stopped: officers get out
    // (a unit after a friend online goes by where they are, how they move and their stars)
    const ft = v.ai.lastTg, td = ft ? Math.hypot(v.pos.x - ft.pos.x, v.pos.z - ft.pos.z) : d;
    if (on && !v.ai.deployed && !v.wreck && v.vel.length() < 2.5 &&
      ((td < 24 && (ft ? ft.foot || ft.vel.length() < 2 : session.mode === "foot" || car.vel.length() < 2)) || ((ft ? ft.stars : law.stars) >= 2 && td < 36))) deployOfficers(v, ft);
  }
  // is anyone watching you?
  law.seen = armoredSight || !!(marine & 2);
  if (law.stars > 0) {
    for (const v of units) if ((v.ai.seeMe ?? v.ai.los) && v.pos.distanceTo(focusPos) < 72) { law.seen = true; break; }
    if (!law.seen) for (const p of peds) if (p.cop && p.state === "cop" && p.pos.distanceTo(focusPos) < 48) { law.seen = true; break; }
    for (const h of helis) if (h.on && !h.dead && !h.leaving && h.sees) law.seen = true;
    if (!law.seen && friendsCopsSee(focusPos, dt)) law.seen = true;   // a friend's police can see me too (P6)
    if (hiddenDiver()) law.seen = false;
    if (law.seen) {
      if (!law.contact) { law.contact = true; law.contactT = simNow; }
      law.lastSeen = simNow; law.hideMsg = false;
    }
    // police still on their way and haven't found you yet: nothing to evade, the clock waits for them
    const responding = !law.contact && simNow - law.wantedT < PURSUIT.noShow;
    if (responding) law.lastSeen = simNow;
    // once they've found you they stay on you for a while before you can shake them
    const chasing = law.contact && simNow - law.contactT < PURSUIT.chaseMin(law.stars);
    if (chasing) law.lastSeen = simNow;   // the out-of-sight clock starts after that
    noteSeen(simNow, focusPos, session.mode === "foot" ? player.vel : car.vel);   // stage 20.3: where they last saw you
    if (!law.seen && !responding && !chasing && !god && !law.hideMsg && simNow - law.lastSeen > 1.5) { law.hideMsg = true; flash("OUT OF SIGHT — STAY HIDDEN", "#ffd38a", 1.6); }
    if (!god && !law.seen && !responding && !chasing && simNow - law.lastSeen > 5 + law.stars * 2.5) {
      law.stars = 0; law.heat = 0;
      flash("EVADED", "#9fe870", 2);
    }
  }
  updateHeli(dt);
  updatePD(dt);
  // respray garage
  law.sprayCD -= dt;
  RESPRAY.ring.material.opacity = 0.45 + 0.35 * Math.sin(simNow * 3);
  if (session.mode === "drive" && !car.wreck && law.sprayCD <= 0 &&
    Math.hypot(car.pos.x - RESPRAY.x, car.pos.z - RESPRAY.z) < 4.3 && car.vel.length() < 7) {
    law.sprayCD = 3;
    if (law.stars > 0 && law.seen) flash("COPS ARE WATCHING", "#ff6b5c", 1.6);
    else {
      let col = SPRAY_COLS[Math.floor(Math.random() * SPRAY_COLS.length)];
      if (col === car.col) col = SPRAY_COLS[(SPRAY_COLS.indexOf(col) + 1) % SPRAY_COLS.length];
      repairVehicle(car, car === ownCar ? car.col : col);   // your own car keeps its teal
      if (!god) { law.stars = 0; law.reports.length = 0; }   // cheat on: a respray doesn't shake them
      law.sprayCD = 10;
      if (ui.fadeRef.current) {
        ui.fadeRef.current.style.transition = "none"; ui.fadeRef.current.style.opacity = "1";
        requestAnimationFrame(() => { if (ui.fadeRef.current) { ui.fadeRef.current.style.transition = "opacity 0.9s"; ui.fadeRef.current.style.opacity = "0"; } });
      }
      flash(god && law.stars ? "RESPRAYED · REPAIRED" : "RESPRAYED · REPAIRED · HEAT GONE", "#ff8be6", 2.4);
    }
  }
  if (ui.msgRef.current && simNow > msgHideAt) ui.msgRef.current.style.opacity = "0";
  updateCash(dt);   // 33.5: cash bags, the give-cash prompt, telling the server about iamgod
  updateBoards(focusPos);   // 40.1: the leaderboards poll, the map crown and the plaza screen (plaza-screen.js)
}

export function init() {
  /* ---------------- BUSTED / WASTED ---------------- */
  overlayT = 0, msgHideAt = 0;
  lastFate = "";
  initCash();
}
