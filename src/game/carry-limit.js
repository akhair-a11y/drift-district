// Online 36.2 carry limit (docs/online/PLAN.md "Weapons and the locker", docs/online/stage-36.md): 6 weapons on you,
// one per slot: melee, pistol, SMG, shotgun, rifle, heavy. Fists are always there and take no slot; grenades and the
// rest of the Tactical Belt (the throwing knife) are counted on the belt (grenades.js), never here.
//  - who: signed-in players. PLAN.md keeps guest play "exactly like today's game" (every gun free, carry them all), so
//    for a guest nothing here changes anything.
//  - bypass: iamgod (its whole loadout for as long as it is on) and a running minigame (activity.js; deathmatch,
//    royale, heist and bounty hand out loadouts and put your own guns back when you leave). When either ends the
//    limit trims what you carry again (enforceCarry).
//  - "on you" is the game's pl.inv[id].owned (18-combat-core.js). A gun you own on the server but don't carry is
//    "owned, not carried": the gun shop hands it back free (TAKE · YOURS) with the rounds it had when it was put away
//    (stash); 36.3 lockers will store it.
// Swaps: a street pickup or a gun on the ground whose slot is taken asks first (E swaps, walking away keeps yours;
// 20-weapons.js updatePickups, weapon-drop.js); the gun you give up lies on the ground (weapon-drop.js dropToGround).
// Buying a gun at the shop whose slot is taken puts your old one away if it is yours, else leaves it on the floor
// (gunshop.js handOver). check:carry covers all of it.
import { WEAPONS, WI, godOn, pl } from "./18-combat-core.js";
import { ownedFree, ownsGun, signedIn } from "./guns-owned.js";
import { onAccount } from "./account.js";
import { actCur } from "./activity.js";
import { saveState } from "./save.js";

export const CARRY_SLOTS = ["melee", "pistol", "smg", "shotgun", "rifle", "heavy"];
export const CARRY_NAME = { melee: "MELEE", pistol: "PISTOL", smg: "SMG", shotgun: "SHOTGUN", rifle: "RIFLE", heavy: "HEAVY" };
// every weapon in the game to its slot (fists: none). The sniper rifle shares the rifle slot with the assault rifle;
// heavy is the rocket launcher (and any launcher added later).
export const CARRY_OF = { bat: "melee", axe: "melee", pistol: "pistol", revolver: "pistol", smg: "smg", shotgun: "shotgun", rifle: "rifle", sniper: "rifle", rpg: "heavy" };
export const CARRY_MAX = CARRY_SLOTS.length;
export function carrySlot(id) {
  if (!id || id === "fists") return null;
  if (CARRY_OF[id]) return CARRY_OF[id];
  const w = WEAPONS && WEAPONS[WI[id]];   // a weapon added later without a line above: guess from what it is
  if (!w) return null;
  return w.melee ? "melee" : w.rocket ? "heavy" : w.pellets > 1 ? "shotgun" : w.long ? "rifle" : w.auto ? "smg" : "pistol";
}

// the limit holds for signed-in players, except under iamgod or in a minigame
export const carryRule = { force: null };   // (tests: true / false overrides signedIn)
export const carryLimitOn = () => (carryRule.force != null ? carryRule.force : signedIn());
export const carryBypass = () => !!(godOn && godOn()) || !!(actCur && actCur());
export const carryActive = () => carryLimitOn() && !carryBypass();

const has = (id) => !!(pl && pl.inv[id] && pl.inv[id].owned);
/** the weapons on you in a slot (any number for a guest or under a bypass) */
export function inSlot(slot) {
  const out = [];
  if (WEAPONS) for (const w of WEAPONS) if (carrySlot(w.id) === slot && has(w.id)) out.push(w.id);
  return out;
}
/** how many weapons you carry (fists and the belt left out) */
export function carryCount() { let n = 0; if (WEAPONS) for (const w of WEAPONS) if (carrySlot(w.id) && has(w.id)) n++; return n; }
/** the gun that stands in the way of taking `id` while the limit holds (another weapon in its slot), or null */
export function carryBlocker(id) {
  if (!carryActive() || has(id)) return null;
  const s = carrySlot(id);
  if (!s) return null;
  return inSlot(s).find((x) => x !== id) || null;
}

// put a gun away: off you, but still yours on the server (36.3 lockers will keep it). Its rounds are remembered so the
// shop hands it back as it was.
export const stash = {};
export function stowGun(id) {
  const inv = pl.inv[id];
  if (!inv || !inv.owned) return false;
  stash[id] = [inv.mag | 0, inv.res | 0];
  inv.owned = false; inv.mag = 0; inv.res = 0;
  leaveHand(id);
  return true;
}
/** the rounds a put-away gun had, once (null if none) */
export function takeStash(id) { const s = stash[id]; delete stash[id]; return s || null; }
// nothing in your hand that you no longer carry
export function leaveHand(id) {
  if (WEAPONS[pl.wi] && WEAPONS[pl.wi].id === id) { pl.prevWi = WI.fists; pl.wi = WI.fists; pl.reloadT = 0; pl.atk = null; pl.lock = null; }
  if (pl.prevWi != null && WEAPONS[pl.prevWi] && WEAPONS[pl.prevWi].id === id) pl.prevWi = WI.fists;
}

// A street pickup offering a swap right now (20-weapons.js sets it while you stand on one, weapon-drop.js shows the
// prompt and E takes it). { id, old, accept() }
export let carryOffer = null;
export function setCarryOffer(o) { carryOffer = o; }

// ---- each frame (20-weapons.js updateCombat): when the limit holds, one weapon per slot. Anything over it (iamgod or
// a minigame just ended, the respawn kit, a save and the server's list arriving together) is put away: the gun in
// your hand stays, then the one you've had longest, then one the save had, then one you own on the server. Put away =
// stowed if it's yours on the server, else gone (a cheat gun, a pickup, the free kit). Returns the guns put away.
const got = {};   // weapon -> when it came onto you (game time)
export function enforceCarry(now = 0) {
  if (!pl || !WEAPONS) return null;
  for (const w of WEAPONS) {
    if (has(w.id)) { if (got[w.id] == null) got[w.id] = now; } else delete got[w.id];
  }
  if (!carryActive()) return null;
  let out = null;
  const held = WEAPONS[pl.wi] && WEAPONS[pl.wi].id;
  const saved = (saveState && saveState.applied && saveState.applied.weapons) || {};
  for (const s of CARRY_SLOTS) {
    const ids = inSlot(s);
    if (ids.length < 2) continue;
    ids.sort((a, b) => (b === held) - (a === held) || (got[a] ?? now) - (got[b] ?? now) || (b in saved) - (a in saved) || ownsGun(b) - ownsGun(a) || WI[a] - WI[b]);
    for (const id of ids.slice(1)) {
      const age = now - (got[id] ?? now), stowed = ownedFree(id);   // 36.3: a copy of a gun in your locker isn't yours
      if (stowed) stowGun(id);
      else { const inv = pl.inv[id]; inv.owned = false; inv.mag = 0; inv.res = 0; leaveHand(id); }
      delete got[id];
      (out ||= []).push({ id, kept: ids[0], age, stowed });
    }
  }
  return out;
}
export function forgetCarry() { for (const k in stash) delete stash[k]; carryOffer = null; }
// another account (or signed out): the rounds remembered for put-away guns were the last account's
let carryUser = null;
onAccount((a) => { const who = a && a.state === "signed" ? a.name : null; if (who !== carryUser) { carryUser = who; forgetCarry(); } });
