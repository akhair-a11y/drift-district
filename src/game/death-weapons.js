/*
  Online plan 36.4 (PLAN.md "Weapons and the locker", "Death, arrest and fairness"): what a death or an arrest does to
  the weapons you carry. Signed-in players in free roam only, the same cases 33.5 charges Cash for (give-cash.js
  cashFate: not in a minigame, a race or a race test drive). Guests and minigames: nothing changes, no request.

  Death (14-law-loop.js wasted()):
    - every gun you carry loses half its rounds (magazine and spare together, rounded down);
    - the weapon in your hand drops where you fell (weapon-drop.js dropOnDeath): a street pickup anyone can take for
      60 s (you after the respawn, or a friend online: their E asks your game for it), then it's gone;
    - the server stops counting that gun as yours (it's on the street now): /api/loss { hand } in the same report as
      the hospital bill, once per event (worker/losses.js weaponLoss). PLAN.md: "Drop the one in your hand ...
      Everything else stays with you", so the dropped gun is lost; buy it again or pick it up (then it's a pickup).
  Arrest (busted()):
    - the police take every gun you carry; melee (bat, axe) stays with you;
    - the server revokes the ones it has as yours that aren't in one of your lockers (a carried copy of a locker gun
      is a pickup; the locker gun stays): /api/loss { guns }, once per event. Guns put away at the gun shop (36.2,
      not carried) aren't taken.
  Respawn (respawnPlayer): signed in with the server's list known, in free roam, there's no free kit any more: you
    walk out with what you carry (the guest kit and its half-ammo top-up are unchanged).
  iamgod: its loadout is session only. While it's on, the guns you carried before turning it on are remembered
    (`real`): on an arrest only those are reported to the server (the rest were the cheat's), and on a death the gun
    in your hand drops only if it's one of those; no ammo is halved (the cheat refills it anyway).

  The server decides ownership; the browser only says what it carried. The answer's guns list replaces ours.
*/
import { WEAPONS, WI, curW, godOn, pl } from "./18-combat-core.js";
import { car } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { serverMoney } from "./economy.js";
import { freeRoam } from "./give-cash.js";
import { ownedGuns, ownedKnown, setOwnedGuns } from "./guns-owned.js";
import { dropOnDeath } from "./weapon-drop.js";
import { leaveHand } from "./carry-limit.js";
import { syncLoadout, finishSwap } from "./holsters.js";
import { simNow } from "./10-damage-explosions.js";

export const DEATH_ARMS = { dropLife: 60, keep: 0.5 };
export const armsLog = [];   // the last few events (the checks read it): { kind, hand, halved, taken, report, r }

// the weapon rules apply: signed in (the server's money), in free roam
export const armsRule = { force: null };   // (tests)
export const armsActive = () => (armsRule.force != null ? armsRule.force : serverMoney() && freeRoam());
// the respawn hands out no free kit: signed in, the owned list known, free roam
export const noFreeKit = () => armsActive() && ownedKnown();

const carried = () => (WEAPONS || []).filter((w) => w.id !== "fists" && pl.inv[w.id] && pl.inv[w.id].owned);
// the guns you carried before iamgod turned on (kept up to date every frame while it's off)
const real = new Set();
export function stepDeathWeapons() {
  if (!pl || !WEAPONS || godOn()) return;
  real.clear();
  for (const w of carried()) real.add(w.id);
}

function toFists() {
  if (pl.inv[curW().id] && pl.inv[curW().id].owned) return;
  pl.prevWi = WI.fists; pl.wi = WI.fists; pl.reloadT = 0; pl.atk = null; pl.lock = null;
  finishSwap();
  syncLoadout(pl, "fists", simNow);
}
// the guns the server will be asked to revoke: forget them now (the answer's list then replaces ours)
function forget(ids) { for (const g of ids) if (ownedGuns.stored && !ownedGuns.stored.has(g)) ownedGuns.ids.delete(g); }

/** Called from wasted() / busted() before the Cash report. Changes what you carry and returns what to tell the server
 *  ({ hand } or { guns }), or null when the rules don't apply. */
export function weaponFate(kind) {
  if (!armsActive() || !pl || !WEAPONS) return null;
  const god = godOn();
  const entry = { kind, hand: null, halved: {}, taken: [], report: null, r: null };
  if (kind === "death") {
    if (!god) for (const w of carried()) {
      if (w.melee) continue;
      const inv = pl.inv[w.id], keep = Math.floor(((inv.mag | 0) + (inv.res | 0)) * DEATH_ARMS.keep);
      entry.halved[w.id] = [(inv.mag | 0) + (inv.res | 0), keep];
      inv.mag = Math.min(inv.mag | 0, keep); inv.res = keep - inv.mag;
      if (WEAPONS[pl.wi] && WEAPONS[pl.wi].id === w.id) pl.reloadT = 0;
    }
    const w = curW();
    if (w && w.id !== "fists" && pl.inv[w.id] && pl.inv[w.id].owned && (!god || real.has(w.id))) {
      const at = session.mode === "drive" && car && car.pos ? car.pos : player.pos;
      if (dropOnDeath(w.id, at, DEATH_ARMS.dropLife)) entry.hand = w.id;
    }
    entry.report = entry.hand && !WEAPONS[WI[entry.hand]].melee ? { hand: entry.hand } : {};
    if (entry.report.hand) forget([entry.hand]);
  } else if (kind === "arrest") {
    for (const w of carried()) {
      if (w.melee) continue;   // the police leave you your melee weapon
      const inv = pl.inv[w.id];
      inv.owned = false; inv.mag = 0; inv.res = 0;
      leaveHand(w.id);
      entry.taken.push(w.id);
    }
    toFists();
    entry.report = { guns: god ? entry.taken.filter((g) => real.has(g)) : entry.taken.slice() };
    forget(entry.report.guns);
  } else return null;
  armsLog.push(entry); if (armsLog.length > 8) armsLog.shift();
  return entry.report;
}

/** the server's answer to the report that carried the weapons (cashFate's promise resolves to it) */
export function weaponAnswer(r) {
  const entry = armsLog[armsLog.length - 1];
  if (entry && !entry.r) entry.r = r || null;
  if (r && r.ok && Array.isArray(r.guns)) setOwnedGuns(r.guns);
  return r;
}

/** wasted() / busted(): the weapons, then the Cash, in one report */
export function fateWithArms(kind, cashFate) {
  const arms = weaponFate(kind);
  const p = cashFate(kind, arms);
  if (arms && p && typeof p.then === "function") p.then(weaponAnswer);
  return p;
}
