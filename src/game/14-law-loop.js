// busted/wasted, per-frame law update (evading, respray, cheat star fade)
import { ui } from "./ctx.js";
import { car, disposeVehicle, ownCar, vehicles } from "./04-vehicles.js";
import { session } from "./05-player.js";
import { resetCar } from "./06-skids-input.js";
import { focusPos, inView } from "./07-traffic.js";
import { peds, rejoinWalk } from "./08-peds.js";
import { repairVehicle, simNow } from "./10-damage-explosions.js";
import { REPORT_CHANCE, STAR_COPS, STAR_HEAT, addHeat, law } from "./11-wanted.js";
import { deployOfficers, spawnPolice } from "./12-police.js";
import { RESPRAY, SPRAY_COLS, heli, updateHeli, updatePD } from "./13-police-heli-hq.js";
import { START_AMMO, WEAPONS, WI, curW, godOn, pl } from "./18-combat-core.js";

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
export function wasted() { if (overlayT > 0) return; overlayT = 3.4; lastFate = "wasted"; bigText("wasted", "#d6413b"); }
export function busted() { if (overlayT > 0) return; overlayT = 3.4; lastFate = "busted"; bigText("busted", "#6aa8ff"); }
export function clearPolice() {
  for (const v of vehicles.slice()) if (v.kind === "police" && v !== car) disposeVehicle(v);
  for (const p of peds) if (p.cop) { p.cop = false; p.state = "init"; }
  heli.on = false; heli.group.visible = false; heli.spot.intensity = 0; heli.beam.visible = false;
}
export function reloadGun() {
  const w = curW();
  if (w.melee || pl.reloadT > 0 || godOn()) return;
  const inv = pl.inv[w.id];
  if (inv.mag < w.mag && inv.res > 0) { pl.reloadT = w.reload; pl.cool = Math.max(pl.cool, 0.1); }
}
export function respawnPlayer() {
  law.stars = 0; law.heat = 0; law.reports.length = 0;
  clearPolice();
  repairVehicle(ownCar);
  pl.hp = 100; pl.armor = 0; pl.flash = 0; pl.lock = null; pl.reloadT = 0;
  // you always walk out with at least the starting kit
  for (const w of WEAPONS) if (START_AMMO[w.id] !== undefined || w.id === "bat") {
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
  // witness reports arrive a few seconds after the crime
  for (let i = law.reports.length - 1; i >= 0; i--)
    if (simNow >= law.reports[i].t) { const r = law.reports.splice(i, 1)[0]; if (Math.random() < REPORT_CHANCE) addHeat(r.h); }
  const god = godOn();
  if (god && law.stars > 0) {   // with the code on, stars melt away: one every 2.5 s even in a chase, all gone 2 s after you're out of sight
    law.godT = (law.godT || 0) + dt;
    if (law.godT > 2.5) { law.godT = 0; law.stars--; law.heat = STAR_HEAT[law.stars]; if (!law.stars) law.reports.length = 0; }
    if (!law.godSeen && simNow - law.godLastSeen > 2) { law.stars = 0; law.heat = 0; law.reports.length = 0; }
  } else law.godT = 0;
  // heat cools off; while wanted it can't drop below your current stars (lose the cops to clear them)
  law.heat = Math.max(STAR_HEAT[law.stars], law.heat - dt * (god ? 12 : law.stars ? 2 : 1.5));
  // keep the right number of units on you
  const units = vehicles.filter((v) => v.kind === "police" && v.ai && v.ai.active && !v.ai.deployed && !v.wreck);
  law.spawnT -= dt;
  const allUnits = vehicles.filter((v) => v.kind === "police" && !v.wreck && v !== car).length;
  if (law.stars > 0 && units.length < STAR_COPS[law.stars] && allUnits < STAR_COPS[law.stars] + 1 && law.spawnT <= 0) { law.spawnT = Math.max(4, 8 - law.stars * 0.8); spawnPolice(); }
  for (const v of vehicles.slice()) {
    if (v.kind !== "police" || v === car) continue;
    const d = Math.hypot(v.pos.x - focusPos.x, v.pos.z - focusPos.z);
    const gone = (d > 280 && (law.stars === 0 || v.wreck || v.ai.deployed)) || d > 700 || ((law.stars === 0 || v.wreck || v.ai.deployed) && d > 70 && !inView(v.pos.x, v.pos.z, 200));
    if (gone) { disposeVehicle(v); continue; }
    // light bar
    const on = law.stars > 0 && v.ai.active;
    const ph = Math.sin(simNow * 13 + v.ai.phase) > 0;
    v.lbR.color.setHex(0xff2030).multiplyScalar(on && ph ? 3.2 : 0.35);
    v.lbB.color.setHex(0x2060ff).multiplyScalar(on && !ph ? 3.2 : 0.35);
    // close enough and you're on foot or stopped: officers get out
    if (on && !v.ai.deployed && !v.wreck && v.vel.length() < 2.5 &&
      ((d < 13 && (session.mode === "foot" || car.vel.length() < 2)) || (law.stars >= 2 && d < 26))) deployOfficers(v);
  }
  // is anyone watching you?
  law.seen = false;
  if (law.stars > 0) {
    for (const v of units) if (v.ai.los && v.pos.distanceTo(focusPos) < 72) { law.seen = true; break; }
    if (!law.seen) for (const p of peds) if (p.cop && p.state === "cop" && p.pos.distanceTo(focusPos) < 30) { law.seen = true; break; }
    law.godSeen = law.seen;   // with the code on, the helicopter alone can't keep you wanted
    if (law.godSeen) law.godLastSeen = simNow;
    if (heli.on && !heli.leaving && heli.pos.distanceTo(focusPos) < 110) law.seen = true;
    if (law.seen) { law.lastSeen = simNow; law.hideMsg = false; }
    else if (!law.hideMsg && simNow - law.lastSeen > 1.5) { law.hideMsg = true; flash("OUT OF SIGHT — STAY HIDDEN", "#ffd38a", 1.6); }
    if (!law.seen && simNow - law.lastSeen > 5 + law.stars * 2.5) {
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
      law.stars = 0; law.reports.length = 0;
      law.sprayCD = 10;
      if (ui.fadeRef.current) {
        ui.fadeRef.current.style.transition = "none"; ui.fadeRef.current.style.opacity = "1";
        requestAnimationFrame(() => { if (ui.fadeRef.current) { ui.fadeRef.current.style.transition = "opacity 0.9s"; ui.fadeRef.current.style.opacity = "0"; } });
      }
      flash("RESPRAYED · REPAIRED · HEAT GONE", "#ff8be6", 2.4);
    }
  }
  if (ui.msgRef.current && simNow > msgHideAt) ui.msgRef.current.style.opacity = "0";
}

export function init() {
  /* ---------------- BUSTED / WASTED ---------------- */
  overlayT = 0, msgHideAt = 0;
  lastFate = "";
}
