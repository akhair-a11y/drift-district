// Server-side 35.1 quote. Only a trusted vehicle lookup supplies provenance.
// 35.2 (A-register): registration shops, the chop shop and temporary parking, decided here (PLAN.md "Cars you own").
//   - The value comes from the catalogue by model id (src/game/vehicle-values.js), never from the browser.
//   - The browser reports the car's flags (street origin, cheat-spawned, mission, police, ...), its damage and the
//     wanted level; anything not a known street model or carrying a can't-register flag is refused (registrationQuote).
//     A later stage may verify damage and wanted on the server; for now they are capped and taken as reported.
//   - Registering pays 15% of the value (min $1,000) through wallets().change(uid, fee, "registration", ...), takes
//     a garage slot (sum of the slots of the homes you own, the motel room counts 1) and gives new plates.
//   - No slot or not enough money: park it for 24 real hours (no slot used, at most PARK_MAX at once) or sell it
//     to the chop shop for 10-20% of its value (reason "carsale", an earning, source "chop:<key>"), with a 4-minute
//     cooldown and at most 4 a real day (Dec 21: was "sale", 12-25%, 2 minutes apart, 8 a day, not counted by the cheat flag or boards).
//   - Each car the browser saw gets a key; one key is registered, parked or sold once (UNIQUE(owner, car_key)).
import { streetValue } from "../src/game/vehicle-values.js";
import { PROPERTY } from "../src/game/property-data.js";
import { PAINTS } from "../src/config.js";
import { CRAFT_HOMES, CRAFT_MAX, craftKindOfHome, craftValue } from "../src/game/craft-values.js";   // 35.6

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
export const CHOP_COOLDOWN_MS = 240 * 1000; // one chop sale every 4 minutes
export const CHOP_DAILY = 4;                // and at most 4 a real day
export const MAX_DAMAGE = 50;               // registering needs the car below 50% damage
// chop shop: a share of the value by tier, a little less for a battered car, always 10-20% (PLAN.md: inside 10-25%)
export const CHOP_MIN = 0.1, CHOP_MAX = 0.2;
const CHOP_TIER = { Beater: 0.2, Everyday: 0.16, Sport: 0.12, Exotic: 0.1 };
export function chopShare(tier, damage) {
  const base = CHOP_TIER[tier] ?? 0.1;
  const d = Math.max(0, Math.min(100, Number(damage) || 0));
  return Math.round(Math.max(CHOP_MIN, Math.min(CHOP_MAX, base - 0.05 * d / 100)) * 1000) / 1000;
}
export const regFee = (value) => Math.max(FEE_MIN, Math.round(value * FEE_RATE));

const KEY = /^[A-Za-z0-9_-]{6,40}$/;
const int = (v, lo, hi) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Math.round(Number(v)))) : null);
// colour and mods as the game keeps them (04-vehicles.js v.col, v.mods; car-style.js finish, tint, spoiler,
// handling), capped. 35.5: every Ayan Autos mod is kept, so a car comes back exactly as it was customized.
// Levels are 0..3 (STOCK, L1-L3; finish STOCK/GLOSS/METALLIC/MATTE, tint STOCK/LIGHT/DARK/LIMO, spoiler NONE/LIP/WING/GT).
export const MOD_LEVELS = ["engine", "brakes", "handling", "finish", "tint", "spoiler"];
function cleanLook(c) {
  const m = (c && typeof c.mods === "object" && c.mods) || {};
  const tag = (v) => (v == null ? null : typeof v === "number" ? int(v, 0, 0xffffff) : null);
  const mods = { nitro: !!m.nitro, rim: tag(m.rim), neon: tag(m.neon) };
  for (const k of MOD_LEVELS) mods[k] = int(m[k], 0, 3) ?? 0;
  return { col: int(c && c.col, 0, 0xffffff) ?? 0, mods };
}
const plateBase = (name) => String(name || "DRIVER").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || "DRIVER";
const money$ = (n) => "$" + Number(n).toLocaleString("en-US");

/* ---------------- 35.3: garage slots, one car out, insurance, impound, sell back ---------------- */
// migration 10 in worker/db.js: where each registered car is and what it needs, and who may drive your cars.
//   state  home (in its garage) | out (in the world, one per owner) | wrecked (needs the insurance claim `due`) |
//          impound (at the police station, $500)
//   trip   counts the times it came out: the browser's events (destroyed, arrested, home) name the trip they are
//          about, so each event applies once and only to the car that is out now
//   seen   the browser's last word about the out car (a ping every 30 s); none for OFF_MS = logged off: home
//   near   the last time its owner was in it or within 100 m; none for ABANDON_MS = abandoned: home
export const OWNED_SCHEMA = `
  ALTER TABLE vehicles ADD COLUMN state TEXT NOT NULL DEFAULT 'home';
  ALTER TABLE vehicles ADD COLUMN trip INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE vehicles ADD COLUMN seen INTEGER;
  ALTER TABLE vehicles ADD COLUMN near INTEGER;
  ALTER TABLE vehicles ADD COLUMN due INTEGER;
  CREATE INDEX IF NOT EXISTS vehicles_state ON vehicles(owner, state);
  CREATE TABLE IF NOT EXISTS car_friends (
    owner INTEGER NOT NULL,
    friend INTEGER NOT NULL,
    PRIMARY KEY (owner, friend)
  );
`;
export const ABANDON_MS = 10 * 60 * 1000;   // not driven and no owner within ~100 m for 10 minutes: home
export const OFF_MS = 3 * 60 * 1000;        // no word from the browser for 3 minutes: logged off, home
export const IMPOUND_FEE = 500;             // to get it back at a police station
// 39.4: a car impounded because its house was taken in a raid (due = 0) is free to collect (release below)
const impoundCost = (r) => (r.due != null && Number(r.due) === 0 ? "free: its house was taken in a raid" : money$(IMPOUND_FEE));
export const SELL_RATE = 0.5;               // selling a registered car back at a Clean Plates shop
export const FRIENDS_MAX = 12;
export const CALL_COOLDOWN_MS = 60 * 1000;   // 35.4: one call to your car a minute
// the insurance claim after a wreck: 2% of the value, in $50 steps, $500-$5,000
export const insuranceFee = (value) => Math.max(500, Math.min(5000, Math.round((Number(value) || 0) * 0.02 / 50) * 50));
// 35.5: the shop's rim and neon colours (src/game/car-style.js RIMS / NEONS; check:carmods keeps them the same) and
// paints (src/config.js PAINTS): a paid colour must be one of these
export const MOD_RIMS = [0xb9bdc6, 0x1a1a1e, 0xd4a537, 0x2ee6d0, 0xc81e1e, 0xf2f2f0, 0x4a4f57, 0x8c5a2b, 0x2f6fe0, 0xff4fd8, 0x9cff3a];
export const MOD_NEONS = [null, 0xff3fd2, 0x2ee6d0, 0x3a7bff, 0x7cff3a, 0xffb020, 0xff2a2a, 0x9a4dff, 0xf4f4ff, 0xff7a1a, 0x5ff2ff];
export const MOD_PAINTS = PAINTS;
// a paid Ayan Autos item (worker/prices.js MODS) as the change it makes to the stored look, or null
export function modChange(item, val) {
  if (typeof item !== "string") return null;
  if (item === "paint") return Number.isSafeInteger(val) && MOD_PAINTS.includes(val) ? { col: val } : null;
  if (item === "rim") return Number.isSafeInteger(val) && MOD_RIMS.includes(val) ? { rim: val } : null;
  if (item === "neon") return Number.isSafeInteger(val) && MOD_NEONS.includes(val) ? { neon: val } : null;
  if (item === "nitro") return { nitro: true };
  const m = /^(engine|brakes|handling|finish|tint|spoiler):([1-3])$/.exec(item);
  return m ? { [m[1]]: Number(m[2]) } : null;
}
function readLook(json) { let x = null; try { x = JSON.parse(json); } catch (e) { x = null; } return cleanLook(x || {}); }
export const sellPrice = (value) => Math.max(1, Math.round((Number(value) || 0) * SELL_RATE));
// 35.6: boats and helicopters share the vehicles table; their `home` is the shared "marina" or "helipad" (no
// migration). Every car query keeps to the rest (parked cars have no home yet).
export const CARS_ONLY = "(home IS NULL OR home NOT IN ('marina', 'helipad'))";
const isCraft = (r) => !!r && craftKindOfHome(r.home) !== null;

export class Vehicles {
  // homesOf(uid) -> [prop ids the player owns]; wallet = worker/money.js wallets() (null: shops closed)
  constructor(sql, now = () => Date.now(), wallet = null, homesOf = () => []) {
    this.sql = sql; this.now = now; this.wallet = wallet; this.homesOf = homesOf;
    this.calls = new Map();   // 35.4: uid -> when they last called a car (the cooldown; a restart forgets it, at worst one early call)
  }
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }

  // garage slots: every home you own (the motel room counts, it's everyone's) and how many registered cars use them
  slots(uid) {
    const homes = ["motel", ...this.homesOf(uid).filter((id) => id !== "motel" && PROPERTY[id])]
      .map((id) => ({ id, slots: PROPERTY[id].garage || 0 }));
    const used = new Map(this.q("SELECT home, COUNT(*) AS n FROM vehicles WHERE owner = ? AND status = 'registered' AND " + CARS_ONLY + " GROUP BY home", uid).map((r) => [r.home, Number(r.n)]));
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
    const plate = this.plateFor(uid, name);
    try {
      this.q("INSERT INTO vehicles (owner, car_key, model, value, look, damage, plate, home, status, paid, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'registered', ?, ?)",
        uid, c.key, k.model, k.value, k.look, k.damage, plate, s.free, fee, this.now());
    } catch (e) {   // the same car twice at once: give the fee back
      try { this.wallet.change(uid, fee, "refund", "reg-refund:" + c.key); } catch { /* already refunded */ }
      return { ok: false, code: "done", error: "This car has already been dealt with." };
    }
    const id = Number(this.q("SELECT id FROM vehicles WHERE owner = ? AND car_key = ?", uid, c.key)[0].id);
    // 35.3: the car you just registered is your one car out (you're in it); one already out goes home
    const out = this.bringOut(uid, this.mine(uid, id));
    return { ok: true, id, plate, fee, value: k.value, home: s.free, slots: { total: s.total, used: s.used + 1 }, trip: out.car.trip, sentHome: out.sentHome };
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

  // the chop shop: 10-20% of the value, once per car, with a cooldown and a daily cap. An earning ("carsale"): the
  // cheat flag pays $0 for it and the Earners board and stats count it, like a sell-back
  chop(uid, c) {
    const k = this.check(uid, c, false);
    if (!k.ok) return k;
    if (!this.wallet) return { ok: false, code: "closed", error: "The chop shop opens soon." };
    const t = this.now();
    const recent = this.q("SELECT created FROM vehicles WHERE owner = ? AND status = 'sold' AND created > ? ORDER BY created DESC", uid, t - 24 * 3600 * 1000);
    if (recent.length && t - Number(recent[0].created) < CHOP_COOLDOWN_MS) return { ok: false, code: "cooldown", error: "The chop shop is busy. Come back in a few minutes." };
    if (recent.length >= CHOP_DAILY) return { ok: false, code: "cooldown", error: "The chop shop has had enough cars from you today." };
    const pct = chopShare(k.tier, k.damage), paid = Math.max(1, Math.round(k.value * pct));
    try {
      this.q("INSERT INTO vehicles (owner, car_key, model, value, look, damage, status, paid, created) VALUES (?, ?, ?, ?, ?, ?, 'sold', ?, ?)",
        uid, c.key, k.model, k.value, k.look, k.damage, paid, t);
    } catch (e) { return { ok: false, code: "done", error: "This car has already been dealt with." }; }
    const bad = this.pay(uid, paid, "carsale", "chop:" + c.key, "");
    if (bad) { this.q("DELETE FROM vehicles WHERE owner = ? AND car_key = ? AND status = 'sold'", uid, c.key); return bad.code === "pay" ? { ...bad, error: "The sale didn't go through." } : bad; }
    return { ok: true, paid, pct, value: k.value };
  }

  // parked cars past their 24 hours are gone
  expire(uid) { this.q("UPDATE vehicles SET status = 'expired' WHERE owner = ? AND status = 'parked' AND until <= ?", uid, this.now()); }

  // your garage list: registered and parked cars, the slots, your homes (garage doors), who may drive your cars.
  // 35.3: each registered car's state (home, out, wrecked, impound), its trip, the claim due and the sell-back price
  list(uid) {
    this.expire(uid);
    const back = this.settle(uid);
    const cars = this.q("SELECT id, model, value, look, damage, plate, home, status, until, state, trip, due FROM vehicles WHERE owner = ? AND status IN ('registered', 'parked') AND " + CARS_ONLY + " ORDER BY id", uid)
      .map((r) => ({ id: Number(r.id), model: r.model, value: Number(r.value), look: JSON.parse(r.look), damage: Number(r.damage), plate: r.plate || null, home: r.home || null, status: r.status, until: r.until == null ? null : Number(r.until),
        state: r.status === "registered" ? r.state : null, trip: Number(r.trip) || 0, due: r.due == null ? null : Number(r.due),
        claim: insuranceFee(r.value), sell: sellPrice(r.value), fee: regFee(Number(r.value)) }));
    const s = this.slots(uid);
    return { cars, slots: { total: s.total, used: s.used, free: s.free }, homes: this.myHomes(uid), friends: this.friendNames(uid), back, craft: this.craftRows(uid), craftMax: CRAFT_MAX };
  }

  plateFor(uid, name) {
    const n = Number(this.q("SELECT COUNT(*) AS n FROM vehicles WHERE owner = ? AND plate IS NOT NULL", uid)[0].n);
    return plateBase(name) + (n ? " " + (n + 1) : "");
  }
  myHomes(uid) { return ["motel", ...this.homesOf(uid).filter((id) => id !== "motel" && PROPERTY[id])]; }
  // one of your registered cars (any state), or null
  mine(uid, id) {
    const n = Number(id);
    if (!Number.isSafeInteger(n) || n <= 0) return null;
    const r = this.q("SELECT id, model, value, look, plate, home, status, state, trip, seen, near, due, car_key FROM vehicles WHERE id = ? AND owner = ?", n, uid)[0];
    return r ? { ...r, id: Number(r.id), value: Number(r.value), trip: Number(r.trip) || 0 } : null;
  }
  carOut(r) { return { id: r.id, model: r.model, look: JSON.parse(r.look), plate: r.plate, home: r.home, trip: r.trip, value: r.value }; }

  // cars that are out with no word from the browser (logged off) or nobody near them (abandoned) go home
  settle(uid) {
    const t = this.now(), back = [];
    for (const r of this.q("SELECT id, seen, near FROM vehicles WHERE owner = ? AND status = 'registered' AND state = 'out'", uid)) {
      const why = t - Number(r.seen || 0) >= OFF_MS ? "logged off" : t - Number(r.near || 0) >= ABANDON_MS ? "abandoned" : null;
      if (!why) continue;
      this.q("UPDATE vehicles SET state = 'home' WHERE id = ? AND state = 'out'", r.id);
      back.push({ id: Number(r.id), why });
    }
    return back;
  }

  // take a car out of its garage at one of your homes' doors (`at`). One personal car out at a time: the one already
  // out goes home first. A wrecked car needs its claim, an impounded one the station.
  takeOut(uid, id, at) {
    this.settle(uid);
    const r = this.mine(uid, id);
    if (!r || r.status !== "registered" || isCraft(r)) return { ok: false, code: "car", error: "That isn't one of your cars." };
    const homes = this.myHomes(uid);
    if (!homes.includes(String(at || ""))) return { ok: false, code: "door", error: "You don't own this garage." };
    if (homes.includes(r.home) && r.home !== at) return { ok: false, code: "door", error: `It's in the garage at ${PROPERTY[r.home] ? PROPERTY[r.home].name : "another home"}.` };
    if (r.state === "wrecked") return { ok: false, code: "wrecked", due: r.due, error: `It was destroyed: claim the insurance (${money$(r.due || insuranceFee(r.value))}) first.` };
    if (r.state === "impound") return { ok: false, code: "impound", error: `It's impounded: get it back at a police station (${impoundCost(r)}).` };
    if (r.state === "out") return { ok: false, code: "out", error: "It's already out." };
    return this.bringOut(uid, r);
  }
  bringOut(uid, r) {
    const t = this.now();
    // 35.6: one of each kind out: a car, a boat, a helicopter (a boat coming out doesn't send your car home)
    const same = isCraft(r) ? "home = '" + r.home + "'" : CARS_ONLY;
    const prev = this.q("SELECT id FROM vehicles WHERE owner = ? AND status = 'registered' AND state = 'out' AND id != ? AND " + same, uid, r.id).map((x) => Number(x.id));
    if (prev.length) this.q("UPDATE vehicles SET state = 'home' WHERE owner = ? AND status = 'registered' AND state = 'out' AND id != ? AND " + same, uid, r.id);
    this.q("UPDATE vehicles SET state = 'out', trip = trip + 1, seen = ?, near = ? WHERE id = ?", t, t, r.id);
    return { ok: true, car: this.carOut({ ...r, trip: r.trip + 1 }), sentHome: prev };
  }

  // the out car's trip, checked: yours, registered, out, and the trip the browser names
  outTrip(uid, id, trip) {
    const r = this.mine(uid, id);
    if (!r || r.status !== "registered") return { err: { ok: false, code: "car", error: "That isn't one of your cars." } };
    if (r.state !== "out" || int(trip, 0, 2 ** 31) !== r.trip) return { err: { ok: false, code: "notout", home: true, state: r.state, error: "That car isn't out." } };
    return { r };
  }

  // every ~30 s while a car is out: near = its owner is in it or within ~100 m
  ping(uid, id, trip, near) {
    const gone = this.settle(uid).find((x) => x.id === Number(id));
    if (gone) return { ok: true, home: true, why: gone.why };
    const { r, err } = this.outTrip(uid, id, trip);
    if (err) return err;
    const t = this.now();
    this.q("UPDATE vehicles SET seen = ?" + (near === true ? ", near = ?" : "") + " WHERE id = ?", ...(near === true ? [t, t, r.id] : [t, r.id]));
    const n = near === true ? t : Number(r.near || 0);
    if (t - n >= ABANDON_MS) { this.q("UPDATE vehicles SET state = 'home' WHERE id = ?", r.id); return { ok: true, home: true, why: "abandoned" }; }
    return { ok: true, home: false };
  }

  // what happened to the out car, as the browser saw it. Once per trip (the state moves on), only while it's out:
  //   destroyed -> wrecked, the insurance claim is due; arrested -> impound; home -> back in its garage (log-off)
  event(uid, id, trip, kind) {
    if (!["destroyed", "arrested", "home"].includes(kind)) return { ok: false, code: "bad", error: "Unknown event." };
    const { r, err } = this.outTrip(uid, id, trip);
    if (err) return err;
    if (kind === "destroyed") {
      const due = insuranceFee(r.value);
      this.q("UPDATE vehicles SET state = 'wrecked', due = ? WHERE id = ? AND state = 'out'", due, r.id);
      return { ok: true, state: "wrecked", due };
    }
    const impound = kind === "arrested" && !isCraft(r);   // 35.6: boats and helicopters aren't impounded: back to the berth / pad
    this.q("UPDATE vehicles SET state = ? WHERE id = ? AND state = 'out'", impound ? "impound" : "home", r.id);
    return { ok: true, state: impound ? "impound" : "home", fee: impound ? IMPOUND_FEE : 0 };
  }
  // logging off or signing out: every car you have out goes home
  allHome(uid) {
    const ids = this.q("SELECT id FROM vehicles WHERE owner = ? AND status = 'registered' AND state = 'out'", uid).map((x) => Number(x.id));
    if (ids.length) this.q("UPDATE vehicles SET state = 'home' WHERE owner = ? AND status = 'registered' AND state = 'out'", uid);
    return { ok: true, home: ids };
  }

  pay(uid, amount, reason, source, what) {
    if (!this.wallet) return { ok: false, code: "closed", error: "That opens soon." };
    try { this.wallet.change(uid, amount, reason, source); return null; }
    catch (e) {
      if (/insufficient/i.test(e.message)) return { ok: false, code: "money", error: `Not enough money: ${what} costs ${money$(amount)}.` };
      if (/already/i.test(e.message)) return { ok: false, code: "done", error: "That's already been paid." };
      if (/cheats/i.test(e.message)) return { ok: false, code: "cheats", error: "Cheats on: no earnings." };
      return { ok: false, code: "pay", error: "The payment didn't go through." };
    }
  }

  // the insurance claim after a wreck (Bank first): the car is back in its garage
  claim(uid, id) {
    const r = this.mine(uid, id);
    if (!r || r.status !== "registered") return { ok: false, code: "car", error: "That isn't one of your cars." };
    if (r.state !== "wrecked") return { ok: false, code: "state", error: "That car doesn't need a claim." };
    const due = Number(r.due) || insuranceFee(r.value);
    const bad = this.pay(uid, due, "insurance", `ins:${r.id}:${r.trip}`, "the claim");
    if (bad) return bad;
    this.q("UPDATE vehicles SET state = 'home', due = NULL WHERE id = ?", r.id);
    return { ok: true, paid: due, state: "home" };
  }

  // get an impounded car back at a police station: $500, and it comes out there
  release(uid, id) {
    this.settle(uid);
    const r = this.mine(uid, id);
    if (!r || r.status !== "registered") return { ok: false, code: "car", error: "That isn't one of your cars." };
    if (r.state !== "impound") return { ok: false, code: "state", error: "That car isn't impounded." };
    // 39.4 (worker/raids.js): a car impounded because its house was taken in a raid (due = 0) is free to collect, and
    // gets a garage again (the biggest one with room, else the motel room's)
    const free = r.due != null && Number(r.due) === 0;
    const bad = free ? null : this.pay(uid, IMPOUND_FEE, "fee", `impound:${r.id}:${r.trip}`, "the impound fee");
    if (bad) return bad;
    if (free) {
      const home = r.home === "impound" ? this.slots(uid).free || "motel" : r.home;
      this.q("UPDATE vehicles SET state = 'home', due = NULL, home = ? WHERE id = ?", home, r.id);
      r.home = home;
    } else this.q("UPDATE vehicles SET state = 'home' WHERE id = ?", r.id);
    return { ...this.bringOut(uid, r), paid: free ? 0 : IMPOUND_FEE };
  }

  // sell a registered car back at a Clean Plates shop for 50% of its value, once (you drive it in: it must be out)
  sellBack(uid, id, trip) {
    const { r, err } = this.outTrip(uid, id, trip);
    if (err) return err;
    if (isCraft(r)) return { ok: false, code: "car", error: "Boats and helicopters aren't sold back here." };   // 35.6
    const paid = sellPrice(r.value);
    const bad = this.pay(uid, paid, "carsale", `carsale:${r.id}`, "");
    if (bad) return bad;
    this.q("UPDATE vehicles SET status = 'soldback', state = 'home', paid = ? WHERE id = ?", paid, r.id);
    return { ok: true, paid, value: r.value };
  }

  // a car parked for the day (35.2) registered later from the garage, once a slot is free: the 35.2 fee
  registerParked(uid, name, id) {
    this.expire(uid);
    const r = this.mine(uid, id);
    if (!r || r.status !== "parked") return { ok: false, code: "car", error: "That car isn't parked at your home." };
    const q = streetValue(r.model);
    if (!q) return { ok: false, code: "flag", error: "Only verified street vehicles can be registered." };
    const s = this.slots(uid), fee = regFee(q.value);
    if (!s.free) return { ok: false, code: "slot", error: "No free garage slot." };
    const bad = this.pay(uid, fee, "registration", "reg:" + r.car_key, "registering");
    if (bad) return bad;
    const plate = this.plateFor(uid, name);
    this.q("UPDATE vehicles SET status = 'registered', state = 'home', plate = ?, home = ?, value = ?, paid = ?, until = NULL WHERE id = ? AND status = 'parked'", plate, s.free, q.value, fee, r.id);
    return { ok: true, id: r.id, plate, fee, home: s.free, slots: { total: s.total, used: s.used + 1 } };
  }

  // 35.4 call your car: the car out comes to you, or one from your garage comes out and drives to you. One call a
  // minute per player (CALL_COOLDOWN_MS, kept here: the browser can't skip it). `id` picks the car (the garage list's
  // "Call it"); none = the car out, else the one you drove last. Wrecked and impounded cars can't come.
  call(uid, id) {
    this.settle(uid);
    const t = this.now(), last = this.calls.get(uid) || 0;
    if (t - last < CALL_COOLDOWN_MS) { const wait = Math.ceil((CALL_COOLDOWN_MS - (t - last)) / 1000); return { ok: false, code: "cooldown", wait, error: `You can call your car again in ${wait} s.` }; }
    let r = null;
    if (id != null && id !== "") {
      r = this.mine(uid, id);
      if (!r || r.status !== "registered" || isCraft(r)) return { ok: false, code: "car", error: "That isn't one of your cars." };
    } else {
      const rows = this.q("SELECT id, state FROM vehicles WHERE owner = ? AND status = 'registered' AND " + CARS_ONLY + " ORDER BY (state = 'out') DESC, (state = 'home') DESC, trip DESC, id DESC", uid);
      if (!rows.length) return { ok: false, code: "none", error: "You don't own a car yet. Register one at Clean Plates." };
      r = this.mine(uid, rows[0].id);
    }
    if (r.state === "wrecked") return { ok: false, code: "wrecked", due: r.due, error: `Your ${r.model} was destroyed: claim the insurance (${money$(r.due || insuranceFee(r.value))}) at your garage first.` };
    if (r.state === "impound") return { ok: false, code: "impound", error: `Your ${r.model} is impounded: get it back at a police station (${impoundCost(r)}).` };
    this.calls.set(uid, t);
    if (this.calls.size > 5000) for (const [k, at] of this.calls) if (t - at >= CALL_COOLDOWN_MS) this.calls.delete(k);
    if (r.state === "out") {   // already out: the same trip, it just drives over
      this.q("UPDATE vehicles SET seen = ?, near = ? WHERE id = ?", t, t, r.id);
      return { ok: true, called: true, already: true, car: this.carOut(r), sentHome: [] };
    }
    return { ...this.bringOut(uid, r), called: true, already: false };
  }

  /* ---------------- 35.5: mods and paint saved to the registered car ---------------- */
  // Paid work: the Ayan Autos purchase itself names the car (/api/buy { kind: "mod", item, car: { id, trip, val } }).
  // modTag checks it BEFORE the charge (yours, registered, out, this trip; the item a known mod; a colour one of the
  // shop's own); worker/world.js then charges through prices.js and, once paid, saveMod writes it to the row. So a
  // paid level only ever lands on the row through its own purchase, in the same step as the charge.
  modTag(uid, tag, item) {
    if (!tag || typeof tag !== "object") return { err: { ok: false, code: "car", error: "That isn't one of your cars." } };
    const { r, err } = this.outTrip(uid, tag.id, tag.trip);
    if (err) return { err };
    if (isCraft(r)) return { err: { ok: false, code: "car", error: "That isn't one of your cars." } };   // 35.6
    const change = modChange(item, tag.val);
    if (!change) return { err: { ok: false, code: "mod", error: "That isn't for sale." } };
    return { r, change };
  }
  saveMod(r, change) {
    const look = readLook(r.look);
    if ("col" in change) look.col = change.col; else Object.assign(look.mods, change);
    this.q("UPDATE vehicles SET look = ? WHERE id = ?", JSON.stringify(look), r.id);
    return look;
  }
  // Free work (/api/car/mods { id, trip, look: { col, mods } }): after a change that cost nothing the browser sends the
  // car's whole look. Each difference from the row must be one the shop gives for free: the same value, neon OFF,
  // nitro off, finish / tint / spoiler back to STOCK, or a LOWER engine / brakes / handling level. Anything else
  // (a new colour, rims, neon, a higher level...) needs its purchase: the whole save is refused and the row stays.
  saveFree(uid, id, trip, sent) {
    const { r, err } = this.outTrip(uid, id, trip);
    if (err) return err;
    if (isCraft(r)) return { ok: false, code: "car", error: "That isn't one of your cars." };   // 35.6
    if (!sent || typeof sent !== "object") return { ok: false, code: "bad", error: "Nothing to save." };
    // (a key the browser left out stays as stored: a short save never takes anything off)
    const was = readLook(r.look), sm = sent.mods && typeof sent.mods === "object" ? sent.mods : {};
    const now = cleanLook({ col: sent.col ?? was.col, mods: { ...was.mods, ...sm } }), unpaid = [];
    const rimOf = (x) => (x == null ? MOD_RIMS[0] : x);
    if (now.col !== was.col) unpaid.push("paint");
    if (rimOf(now.mods.rim) !== rimOf(was.mods.rim)) unpaid.push("rim");
    if (now.mods.neon !== was.mods.neon && now.mods.neon != null) unpaid.push("neon");
    if (now.mods.nitro && !was.mods.nitro) unpaid.push("nitro");
    for (const k of ["finish", "tint", "spoiler"]) if (now.mods[k] !== was.mods[k] && now.mods[k] !== 0) unpaid.push(k);
    for (const k of ["engine", "brakes", "handling"]) if (now.mods[k] > was.mods[k]) unpaid.push(k);
    if (unpaid.length) return { ok: false, code: "unpaid", unpaid, look: was, error: "Pay for that at Ayan Autos first." };
    const look = { col: was.col, mods: { ...was.mods, ...now.mods, rim: was.mods.rim } };   // (rim: STOCK stays as it was stored)
    this.q("UPDATE vehicles SET look = ? WHERE id = ?", JSON.stringify(look), r.id);
    return { ok: true, look };
  }

  /* ---------------- 35.6: boats and helicopters (from co-op R66) ---------------- */
  // Same rows as cars (no migration): model "boat:<kind>" or "heli" (src/game/craft-values.js), home "marina" or
  // "helipad" (the one shared marina and helipad), no plates, no garage slot: up to CRAFT_MAX of each kind. They come
  // out at the berth / pad, ping, are destroyed (insurance) and go home exactly as cars do (the routes above), one of
  // each kind out at a time. Arrested with one out: it goes back to its berth (no impound for boats and helicopters).
  craftRows(uid) {
    return this.q("SELECT id, model, value, look, damage, home, state, trip, due FROM vehicles WHERE owner = ? AND status = 'registered' AND home IN ('marina', 'helipad') ORDER BY id", uid)
      .map((r) => ({ id: Number(r.id), model: r.model, kind: craftKindOfHome(r.home), name: (craftValue(r.model) || {}).name || r.model, value: Number(r.value),
        look: readLook(r.look), damage: Number(r.damage), home: r.home, state: r.state, trip: Number(r.trip) || 0, due: r.due == null ? null : Number(r.due), claim: insuranceFee(r.value) }));
  }
  // the boat or helicopter the browser brought to the marina / helipad desk: one of the public ones (boat.js docks,
  // the helipads), by model from the catalogue; flags, damage and the wanted level as reported (capped, like cars)
  checkCraft(uid, c) {
    if (!c || typeof c !== "object") return { ok: false, code: "car", error: "Bring a boat or a helicopter first." };
    if (typeof c.key !== "string" || !KEY.test(c.key)) return { ok: false, code: "car", error: "This one can't be checked." };
    const f = c.flags && typeof c.flags === "object" ? c.flags : {}, model = String(c.model || "").slice(0, 24);
    if (f.police || model === "boat:patrol") return { ok: false, code: "flag", error: "Coast Patrol boats are restricted." };
    for (const [flag, error] of blocked) if (f[flag]) return { ok: false, code: "flag", error };
    const q = craftValue(model);
    if (!q || f.public !== true) return { ok: false, code: "flag", error: "Only the marina's boats and the helipads' helicopters can be registered." };
    if (this.q("SELECT 1 FROM vehicles WHERE owner = ? AND car_key = ?", uid, c.key).length) return { ok: false, code: "done", error: "This one has already been dealt with." };
    const damage = int(c.damage, 0, 100), wanted = int(c.wanted, 0, 5);
    if (damage == null || wanted == null) return { ok: false, code: "car", error: "This one can't be checked." };
    if (wanted > 0) return { ok: false, code: "wanted", error: "Lose the police first." };
    if (damage >= MAX_DAMAGE) return { ok: false, code: "damage", error: "Too damaged: it needs to be below 50% damage." };
    const home = CRAFT_HOMES[q.kind];
    const n = Number(this.q("SELECT COUNT(*) AS n FROM vehicles WHERE owner = ? AND status = 'registered' AND home = ?", uid, home)[0].n);
    if (n >= CRAFT_MAX) return { ok: false, code: "full", error: `You already keep ${CRAFT_MAX} ${q.kind === "boat" ? "boats at the marina" : "helicopters at the helipad"}.` };
    return { ok: true, model, q, home, damage, look: JSON.stringify(cleanLook({ col: c.col, mods: {} })), count: n };
  }
  // register at the marina office / helipad desk: the cars' fee (15%, min $1,000), no plates; it's yours and out
  registerCraft(uid, c) {
    const k = this.checkCraft(uid, c);
    if (!k.ok) return k;
    const fee = k.q.fee;
    const bad = this.pay(uid, fee, "registration", "reg:" + c.key, "registering it");
    if (bad) return bad;
    try {
      this.q("INSERT INTO vehicles (owner, car_key, model, value, look, damage, home, status, paid, created) VALUES (?, ?, ?, ?, ?, ?, ?, 'registered', ?, ?)",
        uid, c.key, k.model, k.q.value, k.look, k.damage, k.home, fee, this.now());
    } catch (e) {   // the same one twice at once: give the fee back
      try { this.wallet.change(uid, fee, "refund", "reg-refund:" + c.key); } catch { /* already refunded */ }
      return { ok: false, code: "done", error: "This one has already been dealt with." };
    }
    const id = Number(this.q("SELECT id FROM vehicles WHERE owner = ? AND car_key = ?", uid, c.key)[0].id);
    const out = this.bringOut(uid, this.mine(uid, id));
    return { ok: true, id, kind: k.q.kind, name: k.q.name, fee, value: k.q.value, home: k.home, count: k.count + 1, max: CRAFT_MAX, trip: out.car.trip, car: out.car, sentHome: out.sentHome };
  }
  // take one out at its desk (the berth / pad there)
  craftOut(uid, id) {
    this.settle(uid);
    const r = this.mine(uid, id);
    if (!r || r.status !== "registered" || !isCraft(r)) return { ok: false, code: "car", error: "That isn't one of yours." };
    if (r.state === "wrecked") return { ok: false, code: "wrecked", due: r.due, error: `It was destroyed: claim the insurance (${money$(r.due || insuranceFee(r.value))}) first.` };
    if (r.state === "out") return { ok: false, code: "out", error: "It's already out." };
    return this.bringOut(uid, r);
  }
  // call your boat / helicopter to a berth / pad (the browser picks the nearest one; nothing drives there): one call a
  // minute per kind (the cars' cooldown, kept here). `id` picks one; none = the one out, else the one used last
  callCraft(uid, kind, id) {
    if (kind !== "boat" && kind !== "heli") return { ok: false, code: "bad", error: "A boat or a helicopter." };
    this.settle(uid);
    const t = this.now(), ck = "craft:" + kind + ":" + uid, last = this.calls.get(ck) || 0;
    if (t - last < CALL_COOLDOWN_MS) { const wait = Math.ceil((CALL_COOLDOWN_MS - (t - last)) / 1000); return { ok: false, code: "cooldown", wait, error: `You can call it again in ${wait} s.` }; }
    const home = CRAFT_HOMES[kind], what = kind === "boat" ? "boat" : "helicopter";
    let r = null;
    if (id != null && id !== "") {
      r = this.mine(uid, id);
      if (!r || r.status !== "registered" || r.home !== home) return { ok: false, code: "car", error: "That isn't one of yours." };
    } else {
      const rows = this.q("SELECT id FROM vehicles WHERE owner = ? AND status = 'registered' AND home = ? ORDER BY (state = 'out') DESC, (state = 'home') DESC, trip DESC, id DESC", uid, home);
      if (!rows.length) return { ok: false, code: "none", error: `You don't own a ${what} yet. Register one at the ${kind === "boat" ? "marina office" : "helipad desk"}.` };
      r = this.mine(uid, rows[0].id);
    }
    if (r.state === "wrecked") return { ok: false, code: "wrecked", due: r.due, error: `Your ${what} was destroyed: claim the insurance (${money$(r.due || insuranceFee(r.value))}) at the ${kind === "boat" ? "marina office" : "helipad desk"} first.` };
    this.calls.set(ck, t);
    if (this.calls.size > 5000) for (const [key, at] of this.calls) if (t - at >= CALL_COOLDOWN_MS) this.calls.delete(key);
    if (r.state === "out") {   // already out: same trip, it's moved to the berth / pad
      this.q("UPDATE vehicles SET seen = ?, near = ? WHERE id = ?", t, t, r.id);
      return { ok: true, called: true, already: true, car: this.carOut(r), sentHome: [] };
    }
    return { ...this.bringOut(uid, r), called: true, already: false };
  }

  // friends who may drive your cars (online: they can take it from you; anyone else is refused)
  friendNames(uid) {
    return this.q("SELECT u.name FROM car_friends f JOIN users u ON u.id = f.friend WHERE f.owner = ? ORDER BY u.name_key", uid).map((x) => x.name);
  }
  friends(uid, op, name) {
    if (op === "list") return { ok: true, friends: this.friendNames(uid) };
    const key = String(name || "").trim().toLowerCase().slice(0, 40);
    const u = key && this.q("SELECT id, name FROM users WHERE name_key = ?", key)[0];
    if (!u) return { ok: false, code: "name", error: "No player by that name." };
    if (Number(u.id) === uid) return { ok: false, code: "name", error: "That's you." };
    if (op === "add") {
      const n = Number(this.q("SELECT COUNT(*) AS n FROM car_friends WHERE owner = ?", uid)[0].n);
      if (n >= FRIENDS_MAX) return { ok: false, code: "full", error: `At most ${FRIENDS_MAX} friends.` };
      this.q("INSERT OR IGNORE INTO car_friends (owner, friend) VALUES (?, ?)", uid, Number(u.id));
    } else if (op === "remove") this.q("DELETE FROM car_friends WHERE owner = ? AND friend = ?", uid, Number(u.id));
    else return { ok: false, code: "bad", error: "Add or remove." };
    return { ok: true, friends: this.friendNames(uid) };
  }
}
