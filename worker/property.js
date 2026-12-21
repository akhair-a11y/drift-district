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
*/
import { KINDS, MAX_GUARDED, PROPERTY, PROPERTIES, isGuarded } from "../src/game/property-data.js";

export const SELL_BACK = 0.5;   // default until Abdallah says otherwise (the plan doesn't give a home sell-back)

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
    return {
      open: !!this.money,
      homes: PROPERTIES.map((p) => ({ id: p.id, name: p.name, kind: p.kind, price: p.price, garage: p.garage, locker: p.locker, vault: p.vault,
        owner: isGuarded(p) ? owners.get(p.id) || null : null, mine: p.kind === "motel" || mine.has(p.id) })),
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
    this.q("DELETE FROM owned_properties WHERE user_id = ? AND prop_id = ?", userId, id);
    this.money.refund(userId, back, "sell home " + id);
    return { ok: true, id, paid: back };
  }
}
export { KINDS };
