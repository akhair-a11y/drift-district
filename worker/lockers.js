/*
  Online plan 36.3: weapon lockers in your homes (PLAN.md "Weapons and the locker", docs/online/stage-36.md).
  The server decides everything here: which homes you have, how many slots each locker has, whether a gun is yours,
  how many rounds go in with it. The browser only asks.

  - Every home you own has its own locker (the motel room is everyone's, so everyone has a motel locker). Slots come
    from the home's tier in src/game/property-data.js (`locker`): motel 2, apartment 4, house 6, villa 8, mansion 12.
  - One gun with its rounds per slot. Only a gun you own on the server (owned_weapons, worker/prices.js armory: guns
    bought at the gun shop) goes in. Melee is free and stays with you. Pickups, police drops, minigame loaners and the
    iamgod loadout are never yours, so they can't be stored. Mission pickups: no mission records a gun as yours yet
    (worker/missions.js pays money only), so there is nothing the server could check; once a mission grants one with
    armory().grant(uid, gun, "mission") it is owned and stores like a bought one.
  - You own one of each gun, so each gun sits in at most one locker (a unique index). A gun in a locker isn't given
    back by /api/load (world.js leaves it out of the save's weapons) and the game doesn't hand it back at the gun shop.
  - While the cheat flag says iamgod is on right now (worker/losses.js), nothing can be stored (taking out still works).
  - Rounds go in with the gun, capped per gun at what you could carry (a full magazine plus the shop's spare-round cap,
    src/game/gunshop.js ammoCap). The browser's number is never trusted beyond that.
  - Taking a gun out can put another one in the same slot in the same step (`put`): the swap the game asks for when
    the carry limit (36.2) has that slot filled by a gun of yours. Both halves are checked before anything changes.
  - A home you sold keeps its locker rows: those guns are listed under the sold home and can be taken out (from any
    of your lockers), never stored into.

  Routes (worker/world.js, signed in only):
    /api/lockers       { token }                                   -> { ok, homes, stored, guns }
    /api/locker/store  { token, home, weapon, ammo, slot? }        -> { ok, slot, ammo, homes, stored }
    /api/locker/take   { token, home, slot, put?: { weapon, ammo } } -> { ok, weapon, ammo, put?, homes, stored }
  homes: [{ id, name, kind, slots, sold?, items: [{ slot, weapon, ammo }] }]; stored: every gun in any locker.

  Table `lockers` (migration 12 in worker/db.js, LOCKERS_SCHEMA).
*/
import { PROPERTY } from "../src/game/property-data.js";
import { GUNS } from "./prices.js";

export const LOCKERS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS lockers (
    user_id INTEGER NOT NULL,
    home TEXT NOT NULL,               -- a home id from src/game/property-data.js
    slot INTEGER NOT NULL,            -- 0 .. the home's locker slots - 1
    weapon TEXT NOT NULL,             -- a gun id from worker/prices.js GUNS
    ammo INTEGER NOT NULL DEFAULT 0,  -- rounds stored with it (magazine and spare together)
    at INTEGER NOT NULL,              -- server time it went in
    PRIMARY KEY (user_id, home, slot)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS lockers_one_gun ON lockers(user_id, weapon);
`;

// the most rounds stored with each gun: a full magazine plus the spare rounds the gun shop lets you carry
// (src/game/gunshop.js ammoCap = max(8 boxes, twice the starting kit); magazines from 18-combat-core.js WEAPONS)
export const LOCKER_AMMO = { pistol: 396, revolver: 198, smg: 990, rifle: 750, shotgun: 198, sniper: 125, rpg: 61 };
export const slotsOf = (id) => (PROPERTY[id] && Number.isSafeInteger(PROPERTY[id].locker) ? PROPERTY[id].locker : 0);
const isGun = (w) => typeof w === "string" && Object.prototype.hasOwnProperty.call(GUNS, w);
const capAmmo = (w, n) => Math.max(0, Math.min(LOCKER_AMMO[w] || 0, Number.isFinite(n) ? Math.floor(n) : 0));
const fail = (error, status = 400, more = {}) => ({ ok: false, error, status, ...more });

export class Lockers {
  // homesOf(uid): ids of the homes the player owns now (the motel is added here); arms: prices.js armory;
  // cheatsOn(uid): iamgod is on right now (losses.js flag().on)
  constructor(sql, now = Date.now, { homesOf = () => [], arms = null, cheatsOn = () => false } = {}) {
    this.sql = sql; this.now = now; this.homesOf = homesOf; this.arms = arms; this.cheatsOn = cheatsOn;
  }
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }
  myHomes(uid) {
    const ids = ["motel", ...(this.homesOf(uid) || [])];
    return [...new Set(ids)].filter((id) => slotsOf(id) > 0);
  }
  rows(uid) { return this.q("SELECT home, slot, weapon, ammo FROM lockers WHERE user_id = ? ORDER BY home, slot", uid); }
  /** every gun the player has in a locker */
  stored(uid) { return this.q("SELECT weapon FROM lockers WHERE user_id = ? ORDER BY weapon", uid).map((r) => r.weapon); }
  /** the gun is in one of the player's lockers (36.4: a carried copy of it is then a pickup, not theirs) */
  holds(uid, w) { return this.q("SELECT 1 AS y FROM lockers WHERE user_id = ? AND weapon = ?", uid, w).length > 0; }

  list(uid) {
    const mine = this.myHomes(uid), rows = this.rows(uid), by = new Map();
    for (const r of rows) { if (!by.has(r.home)) by.set(r.home, []); by.get(r.home).push({ slot: r.slot, weapon: r.weapon, ammo: r.ammo }); }
    const home = (id, sold) => {
      const p = PROPERTY[id] || { name: id, kind: "home" };
      const o = { id, name: p.name, kind: p.kind, slots: slotsOf(id), items: by.get(id) || [] };
      if (sold) o.sold = true;
      return o;
    };
    const homes = mine.map((id) => home(id, false));
    for (const id of by.keys()) if (!mine.includes(id)) homes.push(home(id, true));   // sold homes still holding guns
    return { ok: true, homes, stored: this.stored(uid), guns: this.arms ? this.arms.list(uid) : [] };
  }

  // can `w` go into a locker of this player (the rest of the checks are the slot's)? null when it can, else the refusal
  why(uid, w, leaving = null) {
    if (!isGun(w)) return fail(typeof w === "string" && ["fists", "bat", "axe"].includes(w) ? "Melee weapons stay with you." : "That can't go in a locker.");
    if (this.cheatsOn(uid)) return fail("Turn cheats off to use your locker.", 403, { cheats: true });
    if (!this.arms || !this.arms.owns(uid, w)) return fail("Only guns you own go in your locker.", 403, { notYours: true });
    if (w !== leaving && this.holds(uid, w)) return fail("That gun is already in one of your lockers.", 409, { already: true });
    return null;
  }

  store(uid, b = {}) {
    const home = String(b.home || ""), w = b.weapon;
    if (!this.myHomes(uid).includes(home)) return fail("You don't have a locker there.", 403);
    const no = this.why(uid, w);
    if (no) return no;
    const size = slotsOf(home);
    const used = new Set(this.q("SELECT slot FROM lockers WHERE user_id = ? AND home = ?", uid, home).map((r) => r.slot));
    let slot = b.slot;
    if (slot !== undefined && slot !== null) {
      if (!Number.isSafeInteger(slot) || slot < 0 || slot >= size) return fail("No such slot.");
      if (used.has(slot)) return fail("That slot is taken.", 409);
    } else {
      slot = -1;
      for (let i = 0; i < size; i++) if (!used.has(i)) { slot = i; break; }
      if (slot < 0) return fail(`This locker is full (${size} slots).`, 409, { full: true });
    }
    const ammo = capAmmo(w, Number(b.ammo));
    try {
      this.q("INSERT INTO lockers (user_id, home, slot, weapon, ammo, at) VALUES (?, ?, ?, ?, ?, ?)", uid, home, slot, w, ammo, this.now());
    } catch (e) { return fail("That gun is already in one of your lockers.", 409, { already: true }); }
    const l = this.list(uid);
    return { ok: true, home, slot, weapon: w, ammo, homes: l.homes, stored: l.stored };
  }

  // take the gun in `slot` out; with `put`, the gun given in its place goes into the same slot (a swap)
  take(uid, b = {}) {
    const home = String(b.home || ""), slot = b.slot;
    if (!Number.isSafeInteger(slot)) return fail("No such slot.");
    const row = this.q("SELECT weapon, ammo FROM lockers WHERE user_id = ? AND home = ? AND slot = ?", uid, home, slot)[0];
    if (!row) return fail("That slot is empty.", 404);
    const mine = this.myHomes(uid).includes(home);
    let put = null;
    if (b.put !== undefined && b.put !== null) {
      if (typeof b.put !== "object" || !mine) return fail("You can't put a gun in there.");
      const no = this.why(uid, b.put.weapon, row.weapon);
      if (no) return no;
      if (b.put.weapon === row.weapon) return fail("That's the same gun.");
      put = { weapon: b.put.weapon, ammo: capAmmo(b.put.weapon, Number(b.put.ammo)) };
    }
    // no await between the checks and the writes: the Durable Object runs this as one step
    this.q("DELETE FROM lockers WHERE user_id = ? AND home = ? AND slot = ?", uid, home, slot);
    if (put) this.q("INSERT INTO lockers (user_id, home, slot, weapon, ammo, at) VALUES (?, ?, ?, ?, ?, ?)", uid, home, slot, put.weapon, put.ammo, this.now());
    const l = this.list(uid);
    const out = { ok: true, home, slot, weapon: row.weapon, ammo: capAmmo(row.weapon, row.ammo), homes: l.homes, stored: l.stored };
    if (put) out.put = put;
    return out;
  }

  handle(path, b, u) {
    if (path === "/api/lockers") return this.list(u.id);
    if (path === "/api/locker/store") return this.store(u.id, b);
    if (path === "/api/locker/take") return this.take(u.id, b);
    return fail("unknown", 404);
  }
}
