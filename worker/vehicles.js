// Server-side 35.1 quote. Only a trusted vehicle lookup supplies provenance.
// 35.2 (A-register): registration shops, the chop shop and temporary parking, decided here (PLAN.md "Cars you own").
//   - The value comes from the catalogue by model id (src/game/vehicle-values.js), never from the browser.
//   - The browser reports the car's flags (street origin, cheat-spawned, mission, police, ...), its damage and the
//     wanted level; anything not a known street model or carrying a can't-register flag is refused (registrationQuote).
//     A later stage may verify damage and wanted on the server; for now they are capped and taken as reported.
//   - Registering pays 15% of the value (min $1,000) through wallets().change(uid, fee, "registration", ...), takes
//     a garage slot (sum of the slots of the homes you own, the motel room counts 1) and gives new plates.
//   - No slot or not enough money: park it for 24 real hours (no slot used, at most PARK_MAX at once) or sell it
//     to the chop shop for 10-25% of its value (reason "sale", source "chop:<key>"), with a cooldown and a daily cap.
//   - Each car the browser saw gets a key; one key is registered, parked or sold once (UNIQUE(owner, car_key)).
import { streetValue } from "../src/game/vehicle-values.js";
import { PROPERTY } from "../src/game/property-data.js";

const blocked = [
  ["cheatSpawned", "Cheat vehicles cannot be registered."],
  ["stolenWithCheats", "You took this vehicle while cheats were active."],
  ["police", "Police vehicles are restricted."],
  ["emergency", "Emergency vehicles are restricted."],
  ["military", "Military vehicles are restricted."],
  ["raceEvent", "Return this vehicle to the race organizer."],
  ["mission", "This vehicle belongs to a mission."],
  ["minigame", "This vehicle belongs to a minigame."]
];

export function registrationQuote(lookup, vehicleId, accountId) {
  if (!Number.isSafeInteger(accountId) || accountId <= 0)
    return {ok:false, error:"Sign in to register a vehicle."};
  const vehicle = lookup(vehicleId);
  if (!vehicle) return {ok:false, error:"Vehicle not found."};
  if (vehicle.ownerId != null)
    return {ok:false, error:vehicle.ownerId === accountId ?
      "You already own this vehicle." : "Another player owns this vehicle."};
  for (const [flag,error] of blocked) if (vehicle[flag]) return {ok:false,error};
  const quote = streetValue(vehicle.model);
  if (!quote || vehicle.origin !== "street" || vehicle.stolenWithCheats !== false)
    return {ok:false, error:"Only verified street vehicles can be registered."};
  return {ok:true, ...quote};
}

/* ---------------- 35.2: the vehicles table and the shop routes ---------------- */

// migration 7 in worker/db.js. status: registered | parked (until: when the 24 h run out) | expired | sold (chop shop)
export const VEHICLES_SCHEMA = `
  CREATE TABLE IF NOT EXISTS vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner INTEGER NOT NULL REFERENCES users(id),
    car_key TEXT NOT NULL,            -- the browser's id for the car it stole (one action per car)
    model TEXT NOT NULL,              -- street model id (vehicle-values.js)
    value INTEGER NOT NULL,           -- from the catalogue at the time
    look TEXT NOT NULL,               -- JSON { col, mods }: colour and mods are kept
    damage INTEGER NOT NULL,          -- 0..100 as reported
    plate TEXT,                       -- registered cars: plates with the owner's name
    home TEXT,                        -- registered cars: the home whose garage holds it
    status TEXT NOT NULL,             -- registered | parked | expired | sold
    until INTEGER,                    -- parked: when it goes (ms)
    paid INTEGER NOT NULL DEFAULT 0,  -- registration fee paid, or what the chop shop paid
    created INTEGER NOT NULL,
    UNIQUE(owner, car_key)
  );
  CREATE INDEX IF NOT EXISTS vehicles_owner ON vehicles(owner, status);
`;

export const FEE_RATE = 0.15, FEE_MIN = 1000;
export const PARK_MS = 24 * 3600 * 1000;    // temporary parking: 24 real hours
export const PARK_MAX = 2;                  // temporarily parked cars at once
export const CHOP_COOLDOWN_MS = 120 * 1000; // one chop sale every 2 minutes
export const CHOP_DAILY = 8;                // and at most 8 a real day
export const MAX_DAMAGE = 50;               // registering needs the car below 50% damage
// chop shop: a share of the value by tier, a little less for a battered car, always 10-25%
const CHOP_TIER = { Beater: 0.25, Everyday: 0.2, Sport: 0.15, Exotic: 0.12 };
export function chopShare(tier, damage) {
  const base = CHOP_TIER[tier] ?? 0.1;
  const d = Math.max(0, Math.min(100, Number(damage) || 0));
  return Math.round(Math.max(0.1, Math.min(0.25, base - 0.05 * d / 100)) * 1000) / 1000;
}
export const regFee = (value) => Math.max(FEE_MIN, Math.round(value * FEE_RATE));

const KEY = /^[A-Za-z0-9_-]{6,40}$/;
const int = (v, lo, hi) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : null);
// colour and mods as the game keeps them (04-vehicles.js v.col, v.mods), capped
function cleanLook(c) {
  const m = (c && typeof c.mods === "object" && c.mods) || {};
  const tag = (v) => (v == null ? null : typeof v === "number" ? int(v, 0, 0xffffff) : String(v).slice(0, 24));
  return { col: int(c && c.col, 0, 0xffffff) ?? 0, mods: { engine: int(m.engine, 0, 5) ?? 0, brakes: int(m.brakes, 0, 5) ?? 0, nitro: !!m.nitro, rim: tag(m.rim), neon: tag(m.neon) } };
}
const plateBase = (name) => String(name || "DRIVER").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || "DRIVER";
const money$ = (n) => "$" + Number(n).toLocaleString("en-US");

export class Vehicles {
  // homesOf(uid) -> [prop ids the player owns]; wallet = worker/money.js wallets() (null: shops closed)
  constructor(sql, now = () => Date.now(), wallet = null, homesOf = () => []) {
    this.sql = sql; this.now = now; this.wallet = wallet; this.homesOf = homesOf;
  }
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }

  // garage slots: every home you own (the motel room counts, it's everyone's) and how many registered cars use them
  slots(uid) {
    const homes = ["motel", ...this.homesOf(uid).filter((id) => id !== "motel" && PROPERTY[id])]
      .map((id) => ({ id, slots: PROPERTY[id].garage || 0 }));
    const used = new Map(this.q("SELECT home, COUNT(*) AS n FROM vehicles WHERE owner = ? AND status = 'registered' GROUP BY home", uid).map((r) => [r.home, Number(r.n)]));
    const total = homes.reduce((a, h) => a + h.slots, 0);
    const taken = [...used.values()].reduce((a, n) => a + n, 0);
    // the biggest garage first, the motel room last
    const free = homes.slice(1).sort((a, b) => b.slots - a.slots).concat(homes[0]).find((h) => (used.get(h.id) || 0) < h.slots);
    return { total, used: taken, free: free ? free.id : null };
  }

  // what every shop checks first: the car (model by the catalogue, flags), its key, damage and the wanted level
  check(uid, c, needDamage = true) {
    if (!c || typeof c !== "object") return { ok: false, code: "car", error: "Drive a car in first." };
    if (typeof c.key !== "string" || !KEY.test(c.key)) return { ok: false, code: "car", error: "This car can't be checked." };
    if (c.regId != null) {   // a registered car (its plates came from here)
      const row = this.q("SELECT owner FROM vehicles WHERE id = ? AND status = 'registered'", int(c.regId, 0, 2 ** 52) ?? -1)[0];
      if (row) return { ok: false, code: "owned", error: Number(row.owner) === uid ? "You already own this vehicle." : "Another player owns this vehicle." };
    }
    const f = c.flags && typeof c.flags === "object" ? c.flags : {};
    const rec = { model: String(c.model || "").slice(0, 24), origin: f.street === true ? "street" : "unknown", stolenWithCheats: !!f.stolenWithCheats };
    for (const [flag] of blocked) if (f[flag]) rec[flag] = true;
    const quote = registrationQuote(() => rec, 1, uid);
    if (!quote.ok) return { ok: false, code: "flag", error: quote.error };
    if (this.q("SELECT 1 FROM vehicles WHERE owner = ? AND car_key = ?", uid, c.key).length) return { ok: false, code: "done", error: "This car has already been dealt with." };
    const damage = int(c.damage, 0, 100), wanted = int(c.wanted, 0, 5);
    if (damage == null || wanted == null) return { ok: false, code: "car", error: "This car can't be checked." };
    if (wanted > 0) return { ok: false, code: "wanted", error: "Lose the police first." };
    if (damage >= 100) return { ok: false, code: "damage", error: "This car is a wreck." };
    if (needDamage && damage >= MAX_DAMAGE) return { ok: false, code: "damage", error: "Too damaged: repair it below 50% damage first." };
    return { ok: true, model: rec.model, tier: quote.tier, value: quote.value, damage, look: JSON.stringify(cleanLook(c)) };
  }

  // register: pay the fee, new plates, a garage slot. Refusals say why; codes "slot" and "money" offer parking instead
  register(uid, name, c) {
    const k = this.check(uid, c);
    if (!k.ok) return k;
    const fee = regFee(k.value), s = this.slots(uid);
    if (!s.free) return { ok: false, code: "slot", canPark: true, fee, error: "No free garage slot. Park it for 24 hours or sell it to the chop shop." };
    if (!this.wallet) return { ok: false, code: "closed", error: "Registration opens soon." };
    // no await from the checks to the insert: the Durable Object runs this as one step
    try { this.wallet.change(uid, fee, "registration", "reg:" + c.key); }
    catch (e) {
      return /insufficient/i.test(e.message) ? { ok: false, code: "money", canPark: true, fee, error: `Not enough money: registering costs ${money$(fee)}.` }
        : { ok: false, code: "pay", error: "The payment didn't go through." };
    }
    const n = Number(this.q("SELECT COUNT(*) AS n FROM vehicles WHERE owner = ? AND plate IS NOT NULL", uid)[0].n);
    const plate = plateBase(name) + (n ? " " + (n + 1) : "");
    try {
      this.q("INSERT INTO vehicles (owner, car_key, model, value, look, damage, plate, home, status, paid, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'registered', ?, ?)",
        uid, c.key, k.model, k.value, k.look, k.damage, plate, s.free, fee, this.now());
    } catch (e) {   // the same car twice at once: give the fee back
      try { this.wallet.change(uid, fee, "refund", "reg-refund:" + c.key); } catch { /* already refunded */ }
      return { ok: false, code: "done", error: "This car has already been dealt with." };
    }
    const id = Number(this.q("SELECT id FROM vehicles WHERE owner = ? AND car_key = ?", uid, c.key)[0].id);
    return { ok: true, id, plate, fee, value: k.value, home: s.free, slots: { total: s.total, used: s.used + 1 } };
  }

  // park it in your garage for 24 real hours (no slot, no fee); at most PARK_MAX at once
  park(uid, c) {
    const k = this.check(uid, c, false);
    if (!k.ok) return k;
    this.expire(uid);
    const n = Number(this.q("SELECT COUNT(*) AS n FROM vehicles WHERE owner = ? AND status = 'parked'", uid)[0].n);
    if (n >= PARK_MAX) return { ok: false, code: "parkfull", error: `You already have ${PARK_MAX} cars parked for the day.` };
    const until = this.now() + PARK_MS;
    this.q("INSERT INTO vehicles (owner, car_key, model, value, look, damage, status, until, created) VALUES (?, ?, ?, ?, ?, ?, 'parked', ?, ?)",
      uid, c.key, k.model, k.value, k.look, k.damage, until, this.now());
    const id = Number(this.q("SELECT id FROM vehicles WHERE owner = ? AND car_key = ?", uid, c.key)[0].id);
    return { ok: true, id, until };
  }

  // the chop shop: 10-25% of the value, once per car, with a cooldown and a daily cap
  chop(uid, c) {
    const k = this.check(uid, c, false);
    if (!k.ok) return k;
    if (!this.wallet) return { ok: false, code: "closed", error: "The chop shop opens soon." };
    const t = this.now();
    const recent = this.q("SELECT created FROM vehicles WHERE owner = ? AND status = 'sold' AND created > ? ORDER BY created DESC", uid, t - 24 * 3600 * 1000);
    if (recent.length && t - Number(recent[0].created) < CHOP_COOLDOWN_MS) return { ok: false, code: "cooldown", error: "The chop shop is busy. Come back in a couple of minutes." };
    if (recent.length >= CHOP_DAILY) return { ok: false, code: "cooldown", error: "The chop shop has had enough cars from you today." };
    const pct = chopShare(k.tier, k.damage), paid = Math.max(1, Math.round(k.value * pct));
    try {
      this.q("INSERT INTO vehicles (owner, car_key, model, value, look, damage, status, paid, created) VALUES (?, ?, ?, ?, ?, ?, 'sold', ?, ?)",
        uid, c.key, k.model, k.value, k.look, k.damage, paid, t);
    } catch (e) { return { ok: false, code: "done", error: "This car has already been dealt with." }; }
    try { this.wallet.change(uid, paid, "sale", "chop:" + c.key); }
    catch (e) { this.q("DELETE FROM vehicles WHERE owner = ? AND car_key = ? AND status = 'sold'", uid, c.key); return { ok: false, code: "pay", error: "The sale didn't go through." }; }
    return { ok: true, paid, pct, value: k.value };
  }

  // parked cars past their 24 hours are gone
  expire(uid) { this.q("UPDATE vehicles SET status = 'expired' WHERE owner = ? AND status = 'parked' AND until <= ?", uid, this.now()); }

  // your garage list: registered and parked cars, and the slots
  list(uid) {
    this.expire(uid);
    const cars = this.q("SELECT id, model, value, look, damage, plate, home, status, until FROM vehicles WHERE owner = ? AND status IN ('registered', 'parked') ORDER BY id", uid)
      .map((r) => ({ id: Number(r.id), model: r.model, value: Number(r.value), look: JSON.parse(r.look), damage: Number(r.damage), plate: r.plate || null, home: r.home || null, status: r.status, until: r.until == null ? null : Number(r.until) }));
    const s = this.slots(uid);
    return { cars, slots: { total: s.total, used: s.used } };
  }
}
