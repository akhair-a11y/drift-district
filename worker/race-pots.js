/*
  Online plan 38.5: street races for cash between players (PLAN.md "Missions": "Street race for cash: buy-in races;
  the winner takes the pot"). The race itself runs in the room (Race HQ's shared grid, worker/index.js + race-lobby.js);
  this module only holds the money. The browser never names an amount: the buy-in is part of the pot's key (one of
  src/game/missions/data/jobs.js RACE_POT.buyIns) and the pot is the buy-ins actually paid.

  Routes (world.js, signed in only; JSON { ok, ... } or { ok: false, error }):
    /api/race/buyin  { token, pot: "<grid id>:<buy-in>", laps }  pay the buy-in from Cash into that pot (opens it if
                     it's new). Leaves any other open pot you're in (refunded) and forfeits a started one.
    /api/race/leave  { token, pot }   before the start: your buy-in back; after it: you're out (no refund)
    /api/race/start  { token, pot }   any paid racer, when the grid starts: no more buy-ins. Fewer than 2 paid racers:
                                      everyone's buy-in back (the race goes on for fun).
    /api/race/finish { token, pot, winner, time }  this racer's own report once the race is over: the first PAID
                                      racer across the line as their game saw it ("" if no paid racer finished) and
                                      their own finish time (seconds, 0 for a DNF).
    /api/race/pot    { token, pot }   the pot: buy-in, state, racers, total, winner
  Who wins (the server can't watch the race, so it pays only on what every paid racer's own game agrees on):
    - the pot settles when every racer still in has reported (or at the deadline, RACE_POT.raceMin after the start);
    - it pays when all the reports name the same racer, that racer is still in and reported it themselves with a
      finish time no shorter than RACE_POT.lapSec a lap, and (at the deadline) more than half of the racers still in
      reported. A lone racer left in (everyone else quit) wins on their own report.
    - anything else (a report that disagrees, no paid racer finished, too few reports, the winner's cheat flag):
      every paid racer gets their buy-in back. So a faked winner can void a pot but never take it, and the pot is
      only ever the racers' own buy-ins moving between them: no money is made.
    - no report sooner than RACE_POT.lapSec x laps seconds after the start (server clock): "too soon", try again.
    - a pot that never starts is refunded RACE_POT.openMin after it opened.
  Ledger: buy-in reason "race" (Cash only) source "race:<pot>"; the pot reason "racepot" (earnings: refused while the
  winner's cheat flag is on) source "racepot:<pot>"; a refund reason "refund" source "race-refund:<pot>". Each is
  unique per player, so nobody pays in or is paid twice.
*/
import { POT_KEY, RACE_POT, potBuyIn } from "../src/game/missions/data/jobs.js";

export const RACE_POTS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS race_pots (
    pot TEXT PRIMARY KEY,             -- "<race grid id>:<buy-in>"
    buy_in INTEGER NOT NULL,
    laps INTEGER NOT NULL,            -- the fewest laps any racer paid in for (the minimum time goes by it)
    state TEXT NOT NULL,              -- open | started | paid | refunded
    opened INTEGER NOT NULL,
    started INTEGER,
    ended INTEGER,
    winner_id INTEGER,
    total INTEGER,                    -- what the winner was paid
    why TEXT                          -- why it was refunded
  );
  CREATE INDEX IF NOT EXISTS race_pots_state ON race_pots(state, opened);
  CREATE TABLE IF NOT EXISTS race_pot_racers (
    pot TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    status TEXT NOT NULL,             -- in | out (left after the start) | left (refunded before it) | won | lost | refunded
    report TEXT,                      -- the winner this racer's game saw (lower case), "" none; NULL = no report yet
    finish_ms INTEGER,                -- their own finish time as they reported it
    reported INTEGER,
    joined INTEGER NOT NULL,
    PRIMARY KEY (pot, user_id)
  );
  CREATE INDEX IF NOT EXISTS race_pot_racers_user ON race_pot_racers(user_id, status);
`;

const PAID = ["in", "out"];   // paid in and not (yet) refunded or settled
const usd = (n) => "$" + Number(n).toLocaleString("en-US");

export class RacePots {
  // sql: ctx.storage.sql; now: () => ms; wallet: worker/money.js wallets()
  constructor(sql, now = () => Date.now(), wallet = null) { this.sql = sql; this.now = now; this.wallet = wallet; }
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }
  pot(key) { return this.q("SELECT * FROM race_pots WHERE pot = ?", key)[0] || null; }
  racers(key) { return this.q("SELECT * FROM race_pot_racers WHERE pot = ? ORDER BY joined, user_id", key); }
  me(key, uid) { return this.q("SELECT * FROM race_pot_racers WHERE pot = ? AND user_id = ?", key, uid)[0] || null; }
  minMs(p) { return p.laps * RACE_POT.lapSec * 1000; }

  handle(path, b, u) {
    this.sweep();
    const key = typeof b.pot === "string" ? b.pot : "";
    if (!POT_KEY.test(key) || !potBuyIn(key)) return { ok: false, error: "No such race pot." };
    switch (path) {
      case "/api/race/buyin": return this.buyIn(u, key, b);
      case "/api/race/leave": return this.leave(u, key);
      case "/api/race/start": return this.start(u, key);
      case "/api/race/finish": return this.finish(u, key, b);
      case "/api/race/pot": return this.status(u, key);
      default: return { ok: false, error: "unknown" };
    }
  }

  // open pots past their time: refunded; started pots past the deadline: settled on what was reported
  sweep() {
    const t = this.now();
    for (const p of this.q("SELECT * FROM race_pots WHERE state = 'open' AND opened < ?", t - RACE_POT.openMin * 60000)) this.refundAll(p, "never started");
    for (const p of this.q("SELECT * FROM race_pots WHERE state = 'started' AND started < ?", t - RACE_POT.raceMin * 60000)) this.settle(p, true);
  }

  buyIn(u, key, b) {
    const amount = potBuyIn(key);
    const laps = RACE_POT.laps.includes(b.laps) ? b.laps : 1;
    let p = this.pot(key);
    if (p && p.state !== "open") return { ok: false, error: p.state === "started" ? "That race has started." : "That race's pot is closed." };
    const mine = p && this.me(key, u.id);
    if (mine && mine.status === "in") return { ok: true, already: true, ...this.view(this.pot(key), u.id) };
    if (mine) return { ok: false, error: "You left that race's pot." };
    if (p && this.q("SELECT COUNT(*) AS n FROM race_pot_racers WHERE pot = ? AND status = 'in'", key)[0].n >= RACE_POT.maxRacers) return { ok: false, error: "That pot is full." };
    // one race at a time: an open pot you're still in gives your buy-in back; a started one you left counts you out
    for (const r of this.q("SELECT k.pot FROM race_pot_racers k JOIN race_pots p ON p.pot = k.pot WHERE k.user_id = ? AND k.status = 'in' AND k.pot != ? AND p.state IN ('open', 'started')", u.id, key))
      this.leave(u, r.pot);
    try { this.wallet.change(u.id, amount, "race", "race:" + key); }
    catch (e) {
      if (/insufficient/i.test(e.message)) return { ok: false, error: `You need ${usd(amount)} in Cash for the buy-in.`, short: true };
      return { ok: false, error: /already/i.test(e.message) ? "You left that race's pot." : "That didn't go through." };
    }
    const t = this.now();
    if (!p) this.q("INSERT INTO race_pots (pot, buy_in, laps, state, opened) VALUES (?, ?, ?, 'open', ?)", key, amount, laps, t);
    else if (laps < p.laps) this.q("UPDATE race_pots SET laps = ? WHERE pot = ?", laps, key);
    this.q("INSERT INTO race_pot_racers (pot, user_id, name, status, joined) VALUES (?, ?, ?, 'in', ?)", key, u.id, u.name, t);
    return { ok: true, paid: amount, ...this.view(this.pot(key), u.id) };
  }

  leave(u, key) {
    const p = this.pot(key), me = p && this.me(key, u.id);
    if (!p || !me || me.status !== "in") return { ok: false, error: "You're not in that pot." };
    if (p.state === "open") {
      try { this.wallet.change(u.id, p.buy_in, "refund", "race-refund:" + key); } catch (e) { /* the ledger shows what happened */ }
      this.q("UPDATE race_pot_racers SET status = 'left' WHERE pot = ? AND user_id = ?", key, u.id);
      if (!this.q("SELECT 1 FROM race_pot_racers WHERE pot = ? AND status = 'in'", key).length)
        this.q("UPDATE race_pots SET state = 'refunded', ended = ?, why = 'everyone left' WHERE pot = ? AND state = 'open'", this.now(), key);
      return { ok: true, refunded: p.buy_in };
    }
    if (p.state === "started") {
      this.q("UPDATE race_pot_racers SET status = 'out' WHERE pot = ? AND user_id = ?", key, u.id);
      this.settle(this.pot(key), false);
      return { ok: true, out: true, ...this.view(this.pot(key), u.id) };
    }
    return { ok: false, error: "That race's pot is closed." };
  }

  start(u, key) {
    const p = this.pot(key), me = p && this.me(key, u.id);
    if (!p || !me) return { ok: false, error: "You're not in that pot." };
    if (p.state === "started") return { ok: true, ...this.view(p, u.id) };
    if (p.state !== "open") return { ok: false, error: "That race's pot is closed.", ...this.view(p, u.id) };
    if (me.status !== "in") return { ok: false, error: "You're not in that pot." };
    const n = this.q("SELECT COUNT(*) AS n FROM race_pot_racers WHERE pot = ? AND status = 'in'", key)[0].n;
    if (n < 2) { this.refundAll(p, "one racer"); return { ok: true, refunded: true, ...this.view(this.pot(key), u.id) }; }
    this.q("UPDATE race_pots SET state = 'started', started = ? WHERE pot = ? AND state = 'open'", this.now(), key);
    return { ok: true, ...this.view(this.pot(key), u.id) };
  }

  finish(u, key, b) {
    const p = this.pot(key), me = p && this.me(key, u.id);
    if (!p || !me) return { ok: false, error: "You're not in that pot." };
    if (p.state !== "started") return { ok: p.state === "paid" || p.state === "refunded", ...this.view(p, u.id) };
    if (me.status !== "in") return { ok: false, error: "You're out of that race." };
    if (me.report !== null) return { ok: true, already: true, ...this.view(p, u.id) };
    const since = this.now() - p.started, need = this.minMs(p);
    if (since < need) return { ok: false, error: "Too soon.", retryIn: Math.ceil((need - since) / 1000) };
    const winner = typeof b.winner === "string" ? b.winner.trim().toLowerCase().slice(0, 32) : "";
    const time = Number(b.time);
    this.q("UPDATE race_pot_racers SET report = ?, finish_ms = ?, reported = ? WHERE pot = ? AND user_id = ?",
      winner, Number.isFinite(time) && time > 0 && time < 3600 ? Math.round(time * 1000) : null, this.now(), key, u.id);
    this.settle(this.pot(key), false);
    return { ok: true, ...this.view(this.pot(key), u.id) };
  }

  // pay the pot if the reports agree (see the top of this file), refund it if they can't, wait otherwise
  settle(p, final) {
    if (!p || p.state !== "started") return;
    const all = this.racers(p.pot), live = all.filter((r) => r.status === "in"), paid = all.filter((r) => PAID.includes(r.status));
    const reps = live.filter((r) => r.report !== null);
    const enough = live.length === 1 ? reps.length === 1 : reps.length >= 2 && (final ? reps.length * 2 > live.length : reps.length === live.length);
    if (!enough) { if (final || !live.length) this.refundAll(p, live.length ? "too few reports" : "nobody finished"); return; }
    const vals = new Set(reps.map((r) => r.report));
    if (vals.size !== 1) { this.refundAll(p, "reports disagree"); return; }
    const v = [...vals][0];
    if (!v) { this.refundAll(p, "no paid racer finished"); return; }
    const W = live.find((r) => r.name.toLowerCase() === v);
    if (!W || W.report !== v) { this.refundAll(p, "winner didn't confirm"); return; }
    if (!(W.finish_ms >= this.minMs(p))) { this.refundAll(p, "impossible time"); return; }
    const total = p.buy_in * paid.length;
    try { this.wallet.change(W.user_id, total, "racepot", "racepot:" + p.pot); }
    catch (e) { this.refundAll(p, /cheats/i.test(e.message) ? "cheats" : "pay failed"); return; }
    this.q("UPDATE race_pots SET state = 'paid', ended = ?, winner_id = ?, total = ? WHERE pot = ?", this.now(), W.user_id, total, p.pot);
    this.q("UPDATE race_pot_racers SET status = CASE WHEN user_id = ? THEN 'won' ELSE 'lost' END WHERE pot = ? AND status IN ('in', 'out')", W.user_id, p.pot);
  }

  refundAll(p, why) {
    for (const r of this.racers(p.pot)) {
      if (!PAID.includes(r.status)) continue;
      try { this.wallet.change(r.user_id, p.buy_in, "refund", "race-refund:" + p.pot); } catch (e) { /* the ledger shows what happened */ }
      this.q("UPDATE race_pot_racers SET status = 'refunded' WHERE pot = ? AND user_id = ?", p.pot, r.user_id);
    }
    this.q("UPDATE race_pots SET state = 'refunded', ended = ?, why = ? WHERE pot = ?", this.now(), why, p.pot);
  }

  view(p, uid) {
    if (!p) return { pot: null };
    const all = this.racers(p.pot), w = p.winner_id ? all.find((r) => r.user_id === p.winner_id) : null;
    const counted = all.filter((r) => ["in", "out", "won", "lost"].includes(r.status));
    const mine = all.find((r) => r.user_id === uid);
    return { pot: p.pot, buyIn: p.buy_in, laps: p.laps, state: p.state, total: p.state === "paid" ? p.total : p.buy_in * counted.length,
      racers: counted.map((r) => r.name), me: mine ? mine.status : null, winner: w ? w.name : null, why: p.why || null };
  }
  status(u, key) { const p = this.pot(key); return p ? { ok: true, ...this.view(p, u.id) } : { ok: true, pot: null, state: "none", buyIn: potBuyIn(key), racers: [], total: 0 }; }
}
