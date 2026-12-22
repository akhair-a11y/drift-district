/*
  Online plan 34.1: owning homes, decided on the server (PLAN.md "Houses and properties").
  The catalogue is src/game/property-data.js (shared with the game). Ownership lives in `owned_properties`.

  - The motel room belongs to everyone (nothing to buy).
  - Apartments: private copies, anyone can own each one (once per player).
  - Guarded houses, villas and mansions: one owner at a time (first come first served; a unique index enforces it),
    at most MAX_GUARDED (2) per player.
  - Buying pays the list price (Bank first, then Cash: stage 33's money module decides); selling refunds SELL_BACK
    of what was paid. world.js passes stage 33's wallets (moneyFor in world.js); with money null buying/selling answers "not open yet".
  - A guarded home under raid can't be sold (stage 39 sets `raidLock`).

  39.2 (A-income): each home's vault (cash only; weapons are worker/lockers.js) lives in `home_vaults` (migration 14).
  A guarded home (KINDS[kind].guarded: house, villa, mansion) earns INCOME_RATE (1%) of its list price per real day
  into its vault, worked out from the World's clock whenever the vault or the owner's homes are read: no timers, the
  browser's clock is never asked. Fractional days count, paid in whole dollars (the part of a dollar not yet earned
  stays for the next read). It stops at the vault's cap (time spent full earns nothing) and while nobody owns the house.
  Selling empties the vault into the seller's Cash (reason `sale`, like the house). With the cheat flag on it still
  earns: it's the house's money, not earnings from play (33.5's rule for `sale`).

  39.1 (A-raidserver): each guarded home's security level lives in `home_security` (migration 18). Level 1 (base
  guards: 4 / 6 / 8 by kind) comes with the house. Level 2 Patrol (+4 outside guards) costs 10% of the list price, then
  0.25% a day; Level 3 Fortress (cameras, alarm to the owner, a heavy gunner, armoured doors) 15%, then 0.5% a day
  (numbers from src/game/house-guards.js securityCosts, shared with the game). Upkeep is paid a whole day ahead from the
  owner's wallet (Bank first, reason `security_upkeep`, source sec:<home>:<day start>, so a day is never charged twice),
  worked out from the World's clock whenever the level is read: no timers. A day the wallet can't cover switches the
  level off (back to Level 1) from the end of the last paid day; buying it again restarts it. No changes during a raid.
  Selling or losing the house (a raid takeover) resets it to Level 1. With the cheat flag on nothing can be bought.
*/
import { KINDS, MAX_GUARDED, PROPERTY, PROPERTIES, isGuarded } from "../src/game/property-data.js";
import { SECURITY_LEVELS, securityCosts } from "../src/game/house-guards.js";

export const SELL_BACK = 0.5;   // default until Abdallah says otherwise (the plan doesn't give a home sell-back)
export const INCOME_RATE = 0.01;   // 39.2: a guarded home adds 1% of its price per real day to its vault (PLAN.md)
export const DAY_MS = 86400000;
export const incomePerDay = (p) => (isGuarded(p) ? Math.floor(p.price * INCOME_RATE) : 0);

// migration 14 (worker/db.js): one row per owned home with a vault (cash only)
export const HOME_VAULTS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS home_vaults (
    user_id INTEGER NOT NULL,
    prop_id TEXT NOT NULL,
    cash INTEGER NOT NULL DEFAULT 0 CHECK (cash >= 0),
    accrued INTEGER NOT NULL,          -- ms (World clock): income worked out up to here (39.2)
    earned INTEGER NOT NULL DEFAULT 0, -- income paid in so far (shown to the owner)
    PRIMARY KEY (user_id, prop_id)
  );
`;
let vaultSeq = 0;

// migration 18 (worker/db.js): a guarded home's security level above the base guards and how far its upkeep is paid
export const SECURITY_SCHEMA = `
  CREATE TABLE IF NOT EXISTS home_security (
    prop_id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,          -- the owner who bought it (a new owner starts at Level 1)
    level INTEGER NOT NULL DEFAULT 1,  -- 2 Patrol, 3 Fortress; 1 = switched off (base guards only)
    bought INTEGER NOT NULL,           -- ms (World clock), when this level was bought
    paid_until INTEGER NOT NULL,       -- ms: upkeep paid up to here
    lapsed INTEGER                     -- ms: when unpaid upkeep switched it off (null while on)
  );
`;
const levelInfo = (p, lv) => {
  const c = securityCosts(p, lv), d = SECURITY_LEVELS[lv];
  return { level: lv, label: d.label, installCost: c.installCost, dailyUpkeep: c.dailyUpkeep, outsideGuards: d.extraOutsideGuards,
    cameras: d.cameras, alarm: d.alarmToOwner, heavyGunner: d.heavyGunner, armoredDoors: d.armoredDoors };
};

export class Property {
  // money: { pay(userId, amount, reason) -> { ok, error? }, refund(userId, amount, reason) } or null (not live yet)
  constructor(sql, now = () => Date.now(), money = null) {
    this.sql = sql; this.now = now; this.money = money;
    this.raidLock = () => false;   // 39.3: set by world.js (Raids.isRaided)
    this.onGuardedBuy = () => {};   // 39.5: set by world.js (a new owner is safe from raids for 24 hours)
    this.cheating = () => false;   // 33.5: set by world.js (no security bought while the cheat flag is on)
    // raid follow-ups: worker/raids.js sets this when it's built (Raids' constructor): (viewerId) -> { now, friendOf, cool(id) }
    // for /api/homes' friend flag and the shield / lock / ban times; null before raids are mounted
    this.raidBoard = () => null;
  }
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }
  mine(userId) { return this.q("SELECT prop_id, price, bought FROM owned_properties WHERE user_id = ? ORDER BY bought", userId).map((r) => ({ id: r.prop_id, price: r.price, bought: r.bought })); }
  ownerOf(id) { return this.q("SELECT o.user_id, u.name FROM owned_properties o JOIN users u ON u.id = o.user_id WHERE o.prop_id = ? AND o.guarded = 1", id)[0] || null; }

  // the list the game shows: every home, its price, whether it's open, who holds a guarded one, and what I own.
  // Raid follow-ups: an owned guarded home also carries, for this viewer, `friend` (I'm on its owner's allowed list:
  // car_friends), `shieldUntil` (a new owner's 24 h), `lockUntil` (a failed raid's 1 h, or my own 2 h ban after I was
  // killed raiding it, whichever ends later) and `bannedUntil` (that ban alone); 0 = none. Times are the World's clock:
  // compare with the list's `now`.
  list(userId) {
    const held = this.q("SELECT o.prop_id, o.user_id, u.name FROM owned_properties o JOIN users u ON u.id = o.user_id WHERE o.guarded = 1");
    const owners = new Map(held.map((r) => [r.prop_id, r.name])), ownerIds = new Map(held.map((r) => [r.prop_id, Number(r.user_id)]));
    const mine = new Set(userId ? this.mine(userId).map((m) => m.id) : []);
    const stored = new Map([...mine].map((id) => [id, this.accrue(userId, id)]));   // 39.2: income up to now
    const board = held.length ? this.raidBoard(userId) : null;
    const viewer = (id) => {
      if (!board) return {};
      const owner = ownerIds.get(id);
      return { friend: !!userId && owner !== userId && board.friendOf.has(owner), ...board.cool(id) };
    };
    return {
      open: !!this.money,
      now: this.now(),
      homes: PROPERTIES.map((p) => ({ id: p.id, name: p.name, kind: p.kind, price: p.price, garage: p.garage, locker: p.locker, vault: p.vault,
        owner: isGuarded(p) ? owners.get(p.id) || null : null, mine: p.kind === "motel" || mine.has(p.id),
        income: incomePerDay(p), ...(stored.get(p.id) ? { stored: stored.get(p.id).cash, earned: stored.get(p.id).earned } : {}),
        // 39.1 / 39.3: an owned guarded home's security level (what guards the game spawns) and whether it's under raid
        ...(isGuarded(p) && owners.has(p.id) ? { security: this.securityLevel(p.id), raid: !!this.raidLock(p.id), ...viewer(p.id) } : {}) })),
    };
  }

  // what selling a home now pays: the sell-back of what you paid and the vault's cash (its income worked out first);
  // null when it isn't yours to sell
  saleQuote(userId, id) {
    const p = PROPERTY[id];
    if (!p || p.kind === "motel") return null;
    const row = this.q("SELECT price FROM owned_properties WHERE user_id = ? AND prop_id = ?", userId, id)[0];
    if (!row) return null;
    const v = this.accrue(userId, id);
    return { price: Math.floor(Number(row.price) * SELL_BACK), vault: v ? v.cash : 0 };
  }

  buy(userId, id) {
    const p = PROPERTY[id];
    if (!p) return { ok: false, error: "No such home." };
    if (p.kind === "motel") return { ok: true, already: true };
    if (!this.money) return { ok: false, error: "Homes go on sale soon." };
    if (this.q("SELECT 1 FROM owned_properties WHERE user_id = ? AND prop_id = ?", userId, id).length) return { ok: false, error: "You already own this one." };
    if (isGuarded(p)) {
      if (this.ownerOf(id)) return { ok: false, error: "Someone else owns this house." };
      const held = this.q("SELECT COUNT(*) AS n FROM owned_properties WHERE user_id = ? AND guarded = 1", userId)[0].n;
      if (held >= MAX_GUARDED) return { ok: false, error: `You can hold at most ${MAX_GUARDED} guarded homes.` };
    }
    // no await between the checks, the payment and the insert: the Durable Object runs this as one step
    const paid = this.money.pay(userId, p.price, "buy home " + id, { big: true });
    if (!paid || !paid.ok) return { ok: false, error: (paid && paid.error) || "Not enough money." };
    try {
      this.q("INSERT INTO owned_properties (user_id, prop_id, guarded, price, bought) VALUES (?, ?, ?, ?, ?)", userId, id, isGuarded(p) ? 1 : 0, p.price, this.now());
    } catch (e) {   // the unique index caught a race: give the money back
      this.money.refund(userId, p.price, "refund home " + id);
      return { ok: false, error: "Someone else owns this house." };
    }
    // 39.2: a fresh vault, income counted from now (sell deletes the old row, so nothing carries over)
    this.q("INSERT OR REPLACE INTO home_vaults (user_id, prop_id, cash, accrued, earned) VALUES (?, ?, 0, ?, 0)", userId, id, this.now());
    let shieldUntil;
    if (isGuarded(p)) { this.resetSecurity(id); shieldUntil = this.onGuardedBuy(id); }   // 39.1 Level 1; 39.5 24 h shield
    return { ok: true, id, price: p.price, ...(shieldUntil ? { shieldUntil } : {}) };
  }

  sell(userId, id) {
    const p = PROPERTY[id];
    if (!p || p.kind === "motel") return { ok: false, error: "You can't sell this one." };
    if (!this.money) return { ok: false, error: "Homes go on sale soon." };
    const row = this.q("SELECT price FROM owned_properties WHERE user_id = ? AND prop_id = ?", userId, id)[0];
    if (!row) return { ok: false, error: "You don't own this home." };
    if (isGuarded(p) && this.raidLock(id)) return { ok: false, error: "You can't sell a house while it's being raided." };
    const back = Math.floor(row.price * SELL_BACK);
    const v = this.accrue(userId, id);   // 39.2: income up to the sale, then the vault goes to the seller's Cash
    this.q("DELETE FROM owned_properties WHERE user_id = ? AND prop_id = ?", userId, id);
    this.q("DELETE FROM home_vaults WHERE user_id = ? AND prop_id = ?", userId, id);
    if (isGuarded(p)) this.resetSecurity(id);   // 39.1: the next owner starts at Level 1
    this.money.refund(userId, back, "sell home " + id);
    if (v && v.cash > 0) this.money.refund(userId, v.cash, "sell vault " + id);
    return { ok: true, id, paid: back, vault: v ? v.cash : 0 };
  }

  /* ---------------- 39.1: security levels and their upkeep ---------------- */
  resetSecurity(id) { this.q("DELETE FROM home_security WHERE prop_id = ?", id); }

  // the security level a guarded home has now (1..3), its upkeep worked out first from the World's clock
  securityLevel(id) { return this.settleSecurity(id).level; }

  // Bring a home's security up to now: charge each whole day of upkeep that has started (a day ahead) from the owner's
  // wallet; a day the wallet can't cover switches the level off from the end of the last paid day.
  // Answers { level, bought (the level paid for, 1 when none), paidUntil, lapsed, dailyUpkeep }.
  settleSecurity(id) {
    const p = PROPERTY[id];
    const none = { level: 1, bought: 1, paidUntil: 0, lapsed: 0, dailyUpkeep: 0 };
    if (!p || !isGuarded(p)) return none;
    const r = this.q("SELECT user_id, level, paid_until, lapsed FROM home_security WHERE prop_id = ?", id)[0];
    if (!r) return none;
    const own = this.ownerOf(id);
    if (!own || Number(own.user_id) !== Number(r.user_id)) { this.resetSecurity(id); return none; }   // not the buyer's any more
    const level = Number(r.level);
    let paid = Number(r.paid_until);
    const lapsed = r.lapsed == null ? 0 : Number(r.lapsed);
    if (level <= 1) return { ...none, lapsed };
    const daily = securityCosts(p, level).dailyUpkeep, t = this.now(), uid = Number(r.user_id);
    if (paid <= t && daily > 0) {
      const owed = Math.floor((t - paid) / DAY_MS) + 1;   // whole days started since the last paid one (one ahead)
      let days = 0;
      if (this.money && this.money.charge) {
        days = Math.min(owed, Math.floor(this.money.funds(uid) / daily));
        if (days > 0 && !this.money.charge(uid, days * daily, "security_upkeep", `sec:${id}:${paid}`).ok) days = 0;
      }
      paid += days * DAY_MS;
      if (paid <= t) {   // a day not covered: switched off from the end of the last paid day
        this.q("UPDATE home_security SET level = 1, paid_until = ?, lapsed = ? WHERE prop_id = ?", paid, paid, id);
        return { level: 1, bought: 1, paidUntil: paid, lapsed: paid, dailyUpkeep: 0, switchedOff: true };
      }
      this.q("UPDATE home_security SET paid_until = ? WHERE prop_id = ?", paid, id);
    }
    return { level, bought: level, paidUntil: paid, lapsed: 0, dailyUpkeep: daily };
  }

  // what the laptop's security page shows (/api/security { id }): the owner only
  security(userId, id) {
    const p = PROPERTY[String(id)];
    if (!p) return { ok: false, error: "No such home." };
    if (!isGuarded(p)) return { ok: false, error: "Only guarded houses have security levels." };
    const own = this.ownerOf(p.id);
    if (!own || Number(own.user_id) !== userId) return { ok: false, error: "You don't own this house." };
    const s = this.settleSecurity(p.id);
    return { ok: true, id: p.id, level: s.level, paidUntil: s.paidUntil || null, lapsed: s.lapsed || null, dailyUpkeep: s.dailyUpkeep,
      guards: KINDS[p.kind].guards, raid: !!this.raidLock(p.id), levels: [1, 2, 3].map((lv) => levelInfo(p, lv)),
      sale: this.saleQuote(userId, p.id) };   // raid follow-ups: the laptop's Sell confirm (what /api/home/sell would pay now)
  }

  // buy a level (/api/security/buy { id, level }): 2 Patrol or 3 Fortress pays that level's install price (10% / 15%),
  // which covers the first day; 1 switches the paid level off (nothing back). The level you already have is free (a
  // retry never pays twice).
  buySecurity(userId, id, level) {
    const p = PROPERTY[String(id)];
    if (!p) return { ok: false, error: "No such home." };
    if (!isGuarded(p)) return { ok: false, error: "Only guarded houses have security levels." };
    const lv = level;   // a whole number 1-3 as sent (no strings, no fractions)
    if (lv !== 1 && lv !== 2 && lv !== 3) return { ok: false, error: "Pick level 1, 2 or 3." };
    const own = this.ownerOf(p.id);
    if (!own || Number(own.user_id) !== userId) return { ok: false, error: "You don't own this house." };
    if (this.raidLock(p.id)) return { ok: false, error: "You can't change security during a raid." };
    const cur = this.settleSecurity(p.id);
    if (cur.level === lv) return { ok: true, id: p.id, level: lv, already: true, paid: 0, paidUntil: cur.paidUntil || null, dailyUpkeep: cur.dailyUpkeep };
    const t = this.now();
    if (lv === 1) {
      this.q("UPDATE home_security SET level = 1, lapsed = NULL WHERE prop_id = ?", p.id);
      return { ok: true, id: p.id, level: 1, paid: 0, paidUntil: null, dailyUpkeep: 0 };
    }
    if (!this.money || !this.money.charge) return { ok: false, error: "Security goes on sale soon." };
    if (this.cheating(userId)) return { ok: false, error: "Cheats on: you can't buy anything.", cheats: true };
    const c = securityCosts(p, lv);
    const paid = this.money.charge(userId, c.installCost, "security", `secbuy:${p.id}:${lv}:${t}`);
    if (!paid.ok) return { ok: false, error: paid.error || "Not enough money." };
    this.q(`INSERT INTO home_security (prop_id, user_id, level, bought, paid_until, lapsed) VALUES (?, ?, ?, ?, ?, NULL)
      ON CONFLICT(prop_id) DO UPDATE SET user_id = excluded.user_id, level = excluded.level, bought = excluded.bought,
        paid_until = excluded.paid_until, lapsed = NULL`, p.id, userId, lv, t, t + DAY_MS);
    return { ok: true, id: p.id, level: lv, paid: c.installCost, paidUntil: t + DAY_MS, dailyUpkeep: c.dailyUpkeep, ...(paid.wallet || {}) };
  }

  /* ---------------- 39.2: the vault and its daily income ---------------- */
  // Bring one owned home's vault up to now and return { cash, earned, accrued }; null when not owned (or the motel).
  // Writes only when a whole dollar came in or the vault is full (so frequent reads cost few writes).
  accrue(userId, id) {
    const p = PROPERTY[id];
    if (!p || p.kind === "motel") return null;
    const own = this.q("SELECT bought FROM owned_properties WHERE user_id = ? AND prop_id = ?", userId, id)[0];
    if (!own) return null;
    const t = this.now();
    let v = this.q("SELECT cash, accrued, earned FROM home_vaults WHERE user_id = ? AND prop_id = ?", userId, id)[0];
    if (!v) {   // a home bought before 39.2: its income counts from when it was bought
      v = { cash: 0, accrued: Number(own.bought), earned: 0 };
      this.q("INSERT INTO home_vaults (user_id, prop_id, cash, accrued, earned) VALUES (?, ?, 0, ?, 0)", userId, id, v.accrued);
    }
    v = { cash: Number(v.cash), accrued: Number(v.accrued), earned: Number(v.earned) };
    const rate = incomePerDay(p), cap = p.vault;
    if (!(rate > 0) || !(t > v.accrued)) return v;
    const room = cap === null ? Infinity : Math.max(0, cap - v.cash);
    const due = Math.floor(((t - v.accrued) * rate) / DAY_MS);
    let add, at;
    if (due >= room) { add = room; at = t; }   // full: the rest of the time earns nothing
    else if (due > 0) { add = due; at = v.accrued + Math.floor((due * DAY_MS) / rate); }   // keep the part-dollar
    else return v;
    if (!Number.isSafeInteger(v.cash + add)) { add = 0; at = t; }
    this.q("UPDATE home_vaults SET cash = cash + ?, earned = earned + ?, accrued = ? WHERE user_id = ? AND prop_id = ?", add, add, at, userId, id);
    return { cash: v.cash + add, accrued: at, earned: v.earned + add };
  }

  // what the vault screen shows (/api/vault)
  vault(userId, id) {
    const p = PROPERTY[String(id)];
    if (!p) return { ok: false, error: "No such home." };
    if (p.kind === "motel" || !p.vault && p.vault !== null) return { ok: false, error: "This home has no vault." };
    const v = this.accrue(userId, p.id);
    if (!v) return { ok: false, error: "You don't own this home." };
    const full = p.vault !== null && v.cash >= p.vault;
    return { ok: true, id: p.id, stored: v.cash, cap: p.vault, income: incomePerDay(p), earned: v.earned, full, guarded: isGuarded(p) };
  }

  // Cash in or out of your own vault (/api/vault/move { id, move: { kind: "cash", dir: "in"|"out", amount: n|"all" } }):
  // answers { ok, moved, stored (the vault), cap, cash, bank (your wallet) }.
  // The money module decides your Cash (reasons vault_deposit / vault_withdraw); weapons go through the locker (36.3).
  move(userId, id, move) {
    const p = PROPERTY[String(id)];
    if (!p) return { ok: false, error: "No such home." };
    if (!this.money || !this.money.stash) return { ok: false, error: "Vaults open soon." };
    if (!move || typeof move !== "object" || move.kind !== "cash") return { ok: false, error: "Only cash goes in the vault here." };
    if (move.dir !== "in" && move.dir !== "out") return { ok: false, error: "Invalid direction." };
    const info = this.vault(userId, p.id);
    if (!info.ok) return info;
    if (move.dir === "out" && isGuarded(p) && this.raidLock(p.id)) return { ok: false, error: "You can't empty the vault during a raid." };
    const raw = move.amount;
    if (raw !== "all" && (!Number.isSafeInteger(raw) || raw <= 0)) return { ok: false, error: "Enter a whole dollar amount." };
    const src = `${p.id}:${this.now()}:${++vaultSeq}`;
    if (move.dir === "in") {
      const room = p.vault === null ? Infinity : p.vault - info.stored;
      const have = this.money.cashOf(userId);
      const amt = raw === "all" ? Math.min(have, room) : raw;
      if (!(amt > 0)) return { ok: false, error: room <= 0 ? "The vault is full." : "You have no cash on you." };
      if (amt > room) return { ok: false, error: "The vault is full." };
      const paid = this.money.stash(userId, amt, src);   // no await from here to the write: one step in the Durable Object
      if (!paid.ok) return { ok: false, error: paid.error || "Not enough cash on you." };
      this.q("UPDATE home_vaults SET cash = cash + ? WHERE user_id = ? AND prop_id = ?", amt, userId, p.id);
      return { ok: true, id: p.id, moved: amt, stored: info.stored + amt, cap: p.vault, ...paid.wallet };
    }
    const amt = raw === "all" ? info.stored : raw;
    if (!(amt > 0)) return { ok: false, error: "The vault is empty." };
    if (amt > info.stored) return { ok: false, error: "Not enough cash in the vault." };
    this.q("UPDATE home_vaults SET cash = cash - ? WHERE user_id = ? AND prop_id = ?", amt, userId, p.id);
    const got = this.money.unstash(userId, amt, src);
    if (!got.ok) { this.q("UPDATE home_vaults SET cash = cash + ? WHERE user_id = ? AND prop_id = ?", amt, userId, p.id); return { ok: false, error: got.error || "That didn't go through." }; }
    return { ok: true, id: p.id, moved: -amt, stored: info.stored - amt, cap: p.vault, ...got.wallet };
  }
}
export { KINDS };
