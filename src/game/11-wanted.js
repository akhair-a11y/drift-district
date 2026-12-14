// heat, stars, crimes
import { nearColliders } from "./01-city-layout.js";
import { vehicles } from "./04-vehicles.js";
import { focusPos, rr2 } from "./07-traffic.js";
import { peds } from "./08-peds.js";
import { simNow } from "./10-damage-explosions.js";
import { flash, overlayT } from "./14-law-loop.js";
import { race } from "./26-race-core.js";
import { godOn } from "./18-combat-core.js";

// state owned by this file
export let law, HEAT, STAR_HEAT, STAR_COPS, DISPATCH_DELAY, REPORT_CHANCE, PURSUIT;

export function heatStars(h) { let s = 0; for (let k = 1; k < STAR_HEAT.length; k++) if (h >= STAR_HEAT[k]) s = k; return s; }
export function addHeat(h) {
  law.heat += h;
  const want = heatStars(law.heat);
  if (want > law.stars) addStars(want - law.stars);
}
export function copsWatching(r) {
  for (const v of vehicles)
    if (v.kind === "police" && v.ai && v.ai.active && !v.wreck &&
      v.pos.distanceTo(focusPos) < r && hasLOS(v.pos, focusPos)) return true;
  for (const p of peds) if (p.cop && p.state === "cop" && p.pos.distanceTo(focusPos) < r * 0.6) return true;
  return false;
}
export function addStars(k, why) {
  const before = law.stars;
  law.stars = Math.min(5, law.stars + k);
  law.heat = Math.max(law.heat, STAR_HEAT[law.stars]);
  law.lastSeen = simNow;
  if (law.stars > before) flash("WANTED", "#ff6b5c", 1.6);
  if (before === 0 && law.stars > 0) {
    law.spawnT = DISPATCH_DELAY;   // dispatch takes a moment before the first unit rolls out
    // the police are on their way: you can't "evade" units that haven't found you yet (see updateLaw)
    law.contact = false; law.wantedT = simNow; law.contactT = -99;
  }
}
export function crime(kind, seenByCop) {
  if (overlayT > 0) return;
  if (race && (race.phase === "count" || race.phase === "run")) return;   // street race: the police look the other way
  if (law.cd[kind] && simNow - law.cd[kind] < 3) return;   // one incident, one charge
  law.cd[kind] = simNow;
  const watched = seenByCop || copsWatching(110);
  let h = HEAT[kind] || 20;
  if (kind === "shots" && watched) h *= 2.5;                 // firing in front of the police
  if (kind === "ramcop" && watched) h *= 1.5;
  // cheat on, the game gets harder: every crime is charged at once (no witness roll, no delay) and the first one
  // already earns a star; stars only ever go up (updateLaw keeps the heat from cooling)
  if (godOn() && kind !== "crash") { addHeat(h); if (law.stars === 0) addStars(1); }
  else if (watched || law.stars > 0) addHeat(h);
  else if (kind !== "crash") law.reports.push({ t: simNow + rr2(4, 8), h });   // a witness may call it in a few seconds later
}
// line of sight: does the segment cross any building-sized collider?
export function hasLOS(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
  const n = Math.ceil(L / 4);
  for (let k = 1; k < n; k++) {
    const x = a.x + (dx * k) / n, z = a.z + (dz * k) / n;
    for (const c of nearColliders(x, z, 0.5))
      if (c.x1 - c.x0 > 2.5 && c.z1 - c.z0 > 2.5 && !(c.y0 > 2) && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return false;   // (a roof slab overhead doesn't block a line at street level)
  }
  return true;
}

export function init() {
  /* =====================================================================
     WANTED LEVEL — crimes seen by cops (or reported by witnesses) earn
     stars. Break line of sight long enough and the heat dies down.
     ===================================================================== */
  law = { stars: 0, lastSeen: -99, seen: false, cd: {}, reports: [], spawnT: 0, sprayCD: 0, heat: 0,
    contact: false, wantedT: -99, contactT: -99 };
  // crimes build HEAT; stars only come once enough of it piles up (it cools off when you behave)
  HEAT = { jack: 24, hitped: 28, crash: 6, shots: 22, ramcop: 40, copkill: 90, copcar: 65, tank: 75 };   // (tank: firing a tank's cannon, stage 25)
  // lenient police: a single crime rarely earns a star; it takes a few in a row
  STAR_HEAT = [0, 60, 150, 250, 370, 500];
  STAR_COPS = [0, 1, 2, 2, 3, 4];
  DISPATCH_DELAY = 7;    // seconds before the first unit leaves HQ once you're wanted
  REPORT_CHANCE = 0.7;   // chance a witness actually calls it in
  // evading: the evade clock only starts once police have actually found you (a car, an officer or a helicopter
  // had eyes on you). Then they stay on you for at least chaseMin(stars) seconds before losing them can clear
  // the stars. If no unit has reached you after noShow seconds, the normal out-of-sight clock takes over.
  PURSUIT = { chaseMin: (stars) => 10 + stars * 3, noShow: 75 };
}
