/*
  Online plan 33.5 (PLAN.md "Money"): what death and arrest cost, giving cash face to face, cash bags, and the cheat
  flag (cheats earn nothing). The server decides every number here; the browser only says what happened.

  Routes (world.js, signed in only; JSON { ok, ... } or { ok: false, error }):
    /api/loss   { token, kind: "death"|"arrest", id, killer? }
                -> { ok, lost, cash, bank, bag: { id, amount } | null, again? }
                Death: 10% of Cash (min $100, max $10,000); arrest: 20% (min $500, max $25,000); never more than the
                Cash you carry, Bank untouched. Taken once per event id (the ledger's UNIQUE(user, reason, source)):
                the same death reported twice answers again: true and takes nothing more.
                36.4 weapons (when world.js hands this class the armory and the lockers, setArms):
                  death: hand (the gun in your hand when you died; it drops as a street pickup): the server no longer
                    has it as yours (revoked), if it was yours and not in one of your lockers.
                  arrest: guns (every gun you carried; melee is never sent and never owned): the police take each one
                    the server has as yours and that isn't in a locker (Lockers.holds: a carried copy of a locker gun
                    is a pickup, the locker gun stays).
                  Once per event: the first report of an event id records it (table weapon_losses) and revokes; the
                  same event again answers armsAgain: true and revokes nothing (even if you've bought the gun since).
                  Answers revoked: [...] and guns: [...] (what you own now). With cheats on, the same rules.
                killer (a player's name, not yours): half the death's loss drops as a cash bag, as long as the dead
                player's daily giving allowance covers it (a bag is money one player hands another, so it counts
                against the same $10,000 a day; past it, nothing drops and the half is simply gone).
                40.2 (worker/passive.js, setFair): a repeat kill of the same player by the same killer within 5
                minutes, a passive victim or a passive killer: no bag (noBag: true in the answer).
    /api/give   { token, to, amount, id? } -> { ok, gave, to, cash, bank, left }
                Cash to another signed-in player (an account with a live session in the last 5 minutes), whole
                dollars, at most $10,000 a day per giver (rolling 24 hours, bags dropped included); never to yourself.
                id (optional, the client's) makes a double press pay once.
    /api/bag    { token, id } -> { ok, amount, cash, bank } | { ok: false, error, gone? }
                The first signed-in player to ask gets it (once); a bag lasts 5 minutes. With cheats on: refused
                (it stays for someone else).
    /api/cheats { token, on? } -> { ok, cheats, on, until }
                on: true (iamgod turned on): no earnings for this account for 6 hours, refreshed while it stays on;
                on: false: earnings come back 10 minutes later (so cheat, switch off, cash in doesn't work);
                used: true (a one-off menu code: racer, leavemealone, floatywheels, myballs): no earnings for 10
                minutes; no on: just the status. Sign-out doesn't clear it (else signing out and back in would
                wipe it). While it's on,
                prizes, mission pay, cash bags and car sales pay $0 (worker/money.js EARNINGS / noEarn).

  Tables (migration 9 in db.js, LOSSES_SCHEMA): cheat_flags (user_id, on_now, until),
    cash_bags (id, dropper, amount, made, taken_by, taken_at); 36.4: migration 13, WEAPON_LOSSES_SCHEMA:
    weapon_losses (user_id, kind, event_id, at, revoked)
*/
import { NO_EARN } from "./money.js";

export const LOSS = {
  death: { pct: 0.10, min: 100, max: 10000 },
  arrest: { pct: 0.20, min: 500, max: 25000 },
};
export const GIVE = { day: 10000, onlineMs: 5 * 60000 };
export const BAG = { lifeMs: 5 * 60000, share: 0.5 };
export const CHEAT = { onMs: 6 * 3600e3, offMs: 10 * 60000 };
export const ARMS_MAX = 16;   // the most gun ids one arrest report can name (there are fewer guns than that)
const ID = /^[A-Za-z0-9._-]{4,48}$/;
const DAY = 86400000;

export const LOSSES_SCHEMA = `
  CREATE TABLE IF NOT EXISTS cheat_flags (
    user_id INTEGER PRIMARY KEY,
    on_now INTEGER NOT NULL,          -- 1 while the game says iamgod is on
    until INTEGER NOT NULL            -- ms; no earnings before this
  );
  CREATE TABLE IF NOT EXISTS cash_bags (
    id TEXT PRIMARY KEY,
    dropper INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    made INTEGER NOT NULL,
    taken_by INTEGER,
    taken_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS cash_bags_dropper ON cash_bags(dropper, made);
`;

// 36.4: each death or arrest whose weapons were dealt with, once (migration 13 in db.js)
export const WEAPON_LOSSES_SCHEMA = `
  CREATE TABLE IF NOT EXISTS weapon_losses (
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL,               -- death | arrest
    event_id TEXT NOT NULL,           -- the same id the cash loss went by (/api/loss id)
    at INTEGER NOT NULL,
    revoked TEXT NOT NULL,            -- the gun ids taken, comma separated ('' for none)
    PRIMARY KEY (user_id, kind, event_id)
  );
`;

// what a death or an arrest costs on this much Cash (never more than the Cash itself)
export function lossFor(kind, cash) {
  const r = LOSS[kind];
  if (!r || !Number.isSafeInteger(cash) || cash <= 0) return 0;
  return Math.min(cash, Math.max(r.min, Math.min(r.max, Math.floor(cash * r.pct))));
}

const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
let seq = 0;

export class Losses {
  // sql: the World's storage.sql; wallet: wallets() from money.js; now(): ms
  constructor(sql, wallet, now = Date.now) {
    this.sql = sql; this.wallet = wallet; this.now = now;
  }
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }
  // 36.4: the armory (worker/prices.js, owned_weapons), what a locker holds (worker/lockers.js holds) and the price list
  setArms(arms, holds, guns) { this.arms = arms; this.holds = holds; this.gunList = guns; }
  // 40.2: passive mode and the repeat-kill rule (worker/passive.js Passive): killed(victim, killerName) -> may it drop a bag
  setFair(fair) { this.fair = fair; }

  // ---- the cheat flag
  cheating(uid) {
    const r = uid ? this.q("SELECT until FROM cheat_flags WHERE user_id = ?", uid)[0] : null;
    return !!r && Number(r.until) > this.now();
  }
  flag(uid) {
    const r = this.q("SELECT on_now, until FROM cheat_flags WHERE user_id = ?", uid)[0];
    const until = r ? Number(r.until) : 0, live = until > this.now();
    return { ok: true, cheats: live, on: live && !!(r && r.on_now), until: live ? until : 0 };
  }
  cheats(uid, on, used) {
    const t = this.now();
    if (used === true) {   // a one-off cheat code (racer, leavemealone, ...): no earnings for the cool-down
      this.q(`INSERT INTO cheat_flags (user_id, on_now, until) VALUES (?, 0, ?)
        ON CONFLICT(user_id) DO UPDATE SET until = MAX(until, excluded.until)`, uid, t + CHEAT.offMs);
      return this.flag(uid);
    }
    if (on === true) {
      this.q(`INSERT INTO cheat_flags (user_id, on_now, until) VALUES (?, 1, ?)
        ON CONFLICT(user_id) DO UPDATE SET on_now = 1, until = MAX(until, excluded.until)`, uid, t + CHEAT.onMs);
    } else if (on === false) {
      // off: earnings come back after the cool-down (never sooner than a flag already running out later)
      if (this.cheating(uid)) this.q("UPDATE cheat_flags SET on_now = 0, until = ? WHERE user_id = ?", t + CHEAT.offMs, uid);
    }
    return this.flag(uid);
  }

  // ---- what this player handed out in the last 24 hours (gives and bags dropped)
  givenToday(uid) {
    const since = this.now() - DAY;
    const g = this.q("SELECT COALESCE(SUM(-amount), 0) AS n FROM ledger WHERE user_id = ? AND reason = 'give' AND at > ?", uid, since)[0];
    const b = this.q("SELECT COALESCE(SUM(amount), 0) AS n FROM cash_bags WHERE dropper = ? AND made > ?", uid, since)[0];
    return Number(g.n) + Number(b.n);
  }

  // ---- death and arrest
  loss(u, kind, id, killer, b) {
    const r = this.cashLoss(u, kind, id, killer);
    return r.ok ? this.weaponLoss(u, kind, id, b || {}, r) : r;
  }
  // 36.4: the weapons part of the same event (death: the gun in your hand; arrest: every gun you carried)
  weaponLoss(u, kind, id, b, r) {
    if (!this.arms) return r;
    if (this.q("SELECT 1 AS y FROM weapon_losses WHERE user_id = ? AND kind = ? AND event_id = ?", u.id, kind, id).length)
      return { ...r, armsAgain: true, revoked: [], guns: this.arms.list(u.id) };
    const asked = kind === "death" ? [b.hand] : Array.isArray(b.guns) ? b.guns.slice(0, ARMS_MAX) : [];
    const take = [...new Set(asked.filter((g) => typeof g === "string" && this.gunList && Object.prototype.hasOwnProperty.call(this.gunList, g)))]
      .filter((g) => this.arms.owns(u.id, g) && !(this.holds && this.holds(u.id, g)));
    this.q("INSERT INTO weapon_losses (user_id, kind, event_id, at, revoked) VALUES (?, ?, ?, ?, ?)", u.id, kind, id, this.now(), take.join(","));
    for (const g of take) this.arms.revoke(u.id, g);
    return { ...r, revoked: take, guns: this.arms.list(u.id) };
  }
  cashLoss(u, kind, id, killer) {
    if (!Object.prototype.hasOwnProperty.call(LOSS, kind)) return { ok: false, error: "Unknown loss.", status: 400 };
    if (typeof id !== "string" || !ID.test(id)) return { ok: false, error: "Bad event id.", status: 400 };
    const w = this.wallet.balance(u.id);
    const done = this.q("SELECT -amount AS lost FROM ledger WHERE user_id = ? AND reason = ? AND source = ?", u.id, kind, id)[0];
    if (done) return { ok: true, again: true, lost: Number(done.lost), cash: w.cash, bank: w.bank, bag: null };
    const byPlayer = kind === "death" && typeof killer === "string" && killer.trim() &&
      killer.trim().toLowerCase() !== String(u.name || "").toLowerCase();
    // 40.2 (worker/passive.js): every player kill counts; a repeat kill within 5 minutes, or one with a passive
    // player in it, drops no bag
    const bagOk = byPlayer && (!this.fair || this.fair.killed(u.id, killer));
    const lost = lossFor(kind, w.cash);
    if (lost <= 0) return { ok: true, lost: 0, cash: w.cash, bank: w.bank, bag: null };
    let after;
    try { after = this.wallet.change(u.id, lost, kind, id); }
    catch (e) {
      if (/already/i.test(e.message)) return { ok: true, again: true, lost: 0, ...this.wallet.balance(u.id), bag: null };
      return { ok: false, error: "That didn't go through.", status: 400 };
    }
    let bag = null;
    if (bagOk) {
      const amount = Math.min(Math.floor(lost * BAG.share), Math.max(0, GIVE.day - this.givenToday(u.id)));
      if (amount > 0) {
        bag = { id: hex(6), amount };
        this.q("INSERT INTO cash_bags (id, dropper, amount, made) VALUES (?, ?, ?, ?)", bag.id, u.id, amount, this.now());
      }
    }
    return { ok: true, lost, cash: after.cash, bank: after.bank, bag, ...(byPlayer && !bagOk ? { noBag: true } : null) };
  }

  // ---- a cash bag: the first signed-in player to ask gets it
  pick(u, id) {
    if (typeof id !== "string" || !/^[0-9a-f]{12}$/.test(id)) return { ok: false, error: "No such bag.", gone: true, status: 400 };
    const b = this.q("SELECT * FROM cash_bags WHERE id = ?", id)[0];
    if (!b || b.taken_by != null || this.now() - Number(b.made) > BAG.lifeMs) return { ok: false, error: "That cash is gone.", gone: true, status: 409 };
    if (this.cheating(u.id)) return { ok: false, error: NO_EARN + ".", cheats: true, status: 403 };
    const got = this.q("UPDATE cash_bags SET taken_by = ?, taken_at = ? WHERE id = ? AND taken_by IS NULL RETURNING amount", u.id, this.now(), id);
    if (!got.length) return { ok: false, error: "That cash is gone.", gone: true, status: 409 };
    try {
      const w = this.wallet.change(u.id, Number(got[0].amount), "bag", "bag:" + id);
      return { ok: true, amount: Number(got[0].amount), cash: w.cash, bank: w.bank };
    } catch (e) {
      this.q("UPDATE cash_bags SET taken_by = NULL, taken_at = NULL WHERE id = ?", id);   // put it back
      return { ok: false, error: /cheats/i.test(e.message) ? NO_EARN + "." : "That didn't go through.", status: 400 };
    }
  }

  // ---- giving cash face to face
  give(u, to, amount, id) {
    if (!Number.isSafeInteger(amount) || amount <= 0) return { ok: false, error: "Enter a whole dollar amount.", status: 400 };
    if (amount > GIVE.day) return { ok: false, error: `You can give at most $${GIVE.day.toLocaleString("en-US")} a day.`, status: 400 };
    const key = typeof to === "string" ? to.trim().toLowerCase() : "";
    const r = key ? this.q("SELECT id, name, banned FROM users WHERE name_key = ?", key)[0] : null;
    if (!r || r.banned) return { ok: false, error: "They need to be signed in to get cash.", status: 404 };
    if (r.id === u.id) return { ok: false, error: "You can't give cash to yourself.", status: 400 };
    if (!this.q("SELECT 1 FROM sessions WHERE user_id = ? AND seen > ?", r.id, this.now() - GIVE.onlineMs).length)
      return { ok: false, error: "They need to be signed in to get cash.", status: 409 };
    const source = typeof id === "string" && ID.test(id) ? "give:" + id : `give:${this.now()}:${++seq}`;
    if (this.q("SELECT 1 FROM ledger WHERE user_id = ? AND reason = 'give' AND source = ?", u.id, source).length)
      return { ok: true, again: true, gave: 0, to: r.name, ...this.wallet.balance(u.id), left: Math.max(0, GIVE.day - this.givenToday(u.id)) };
    const left = GIVE.day - this.givenToday(u.id);
    if (amount > left) return { ok: false, error: left > 0 ? `You can give $${left.toLocaleString("en-US")} more today.` : "You've given all you can today.", left: Math.max(0, left), status: 429 };
    try {
      const w = this.wallet.transfer(u.id, r.id, amount, source);
      return { ok: true, gave: amount, to: r.name, cash: w.cash, bank: w.bank, left: left - amount };
    } catch (e) {
      return { ok: false, error: /insufficient/i.test(e.message) ? "You don't have that much cash." : "That didn't go through.", status: 400 };
    }
  }

  // one entry point for world.js
  handle(path, b, u) {
    if (path === "/api/loss") return this.loss(u, b.kind, b.id, b.killer, b);
    if (path === "/api/give") return this.give(u, b.to, b.amount, b.id);
    if (path === "/api/bag") return this.pick(u, b.id);
    if (path === "/api/cheats") return this.cheats(u.id, b.on === true ? true : b.on === false ? false : undefined, b.used === true);
    return { ok: false, error: "unknown", status: 404 };
  }
}
