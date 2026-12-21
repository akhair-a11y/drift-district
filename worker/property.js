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
*/
import { KINDS, MAX_GUARDED, PROPERTY, PROPERTIES, isGuarded } from "../src/game/property-data.js";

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

export class Property {
  // money: { pay(userId, amount, reason) -> { ok, error? }, refund(userId, amount, reason) } or null (not live yet)
  constructor(sql, now = () => Date.now(), money = null) { this.sql = sql; this.now = now; this.money = money; this.raidLock = () => false; }
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }
  mine(userId) { return this.q("SELECT prop_id, price, bought FROM owned_properties WHERE user_id = ? ORDER BY bought", userId).map((r) => ({ id: r.prop_id, price: r.price, bought: r.bought })); }
  ownerOf(id) { return this.q("SELECT o.user_id, u.name FROM owned_properties o JOIN users u ON u.id = o.user_id WHERE o.prop_id = ? AND o.guarded = 1", id)[0] || null; }

  // the list the game shows: every home, its price, whether it's open, who holds a guarded one, and what I own
  list(userId) {
    const owners = new Map(this.q("SELECT o.prop_id, u.name FROM owned_properties o JOIN users u ON u.id = o.user_id WHERE o.guarded = 1").map((r) => [r.prop_id, r.name]));
    const mine = new Set(userId ? this.mine(userId).map((m) => m.id) : []);
    const stored = new Map([...mine].map((id) => [id, this.accrue(userId, id)]));   // 39.2: income up to now
    return {
      open: !!this.money,
      homes: PROPERTIES.map((p) => ({ id: p.id, name: p.name, kind: p.kind, price: p.price, garage: p.garage, locker: p.locker, vault: p.vault,
        owner: isGuarded(p) ? owners.get(p.id) || null : null, mine: p.kind === "motel" || mine.has(p.id),
        income: incomePerDay(p), ...(stored.get(p.id) ? { stored: stored.get(p.id).cash, earned: stored.get(p.id).earned } : {}) })),
    };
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
    return { ok: true, id, price: p.price };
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
    this.money.refund(userId, back, "sell home " + id);
    if (v && v.cash > 0) this.money.refund(userId, v.cash, "sell vault " + id);
    return { ok: true, id, paid: back, vault: v ? v.cash : 0 };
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
