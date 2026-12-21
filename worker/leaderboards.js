/*
  Online plan 40.1 (PLAN.md "Leaderboards"): the leaderboards, worked out by the server from its own database.
  The browser only reads them; it never sends a number, a rank or a clock.

  Route (world.js): /api/boards { token? } -> { ok, at, week, resetsAt, boards: [...], crown, titles }
    token is optional: anyone may read the boards (the crown on the map is for everyone); with it, each board also
    gives "me" (your rank and number, or null when you're not on it). Only in-game usernames are ever shown.
    boards[i] = { id, name, weekly, live, unit, note?, top: [{ rank, name, value, title? }] (TOP rows), count, me }
    crown: the #1 net-worth player's name while they're online (a session seen in the last 5 minutes), else null.
    titles: { name: "Top Earner" | "Most Wanted" } for last week's weekly winners (shown on the boards for a week).

  Who is on a board: signed-in accounts only (guests never reach the database), never an admin account
  (users.admin = 1) and never a banned one. Cheat earnings are never in the ledger: worker/money.js refuses every
  EARNINGS row while the account's cheat flag is on (33.5), and a cheated mission pays nobody, so the boards that read
  the ledger can't count them.

  Boards:
    networth  (never resets)  Cash + Bank (wallets) + cash in your home vaults (home_vaults.cash as stored; income
              not yet worked out by a vault read isn't counted) + your homes at their list price
              (src/game/property-data.js; the price paid if a home left the catalogue) + your registered cars, boats
              and helicopters at their catalogue value (vehicles.status = 'registered').
    earners   (weekly)        money earned this week: ledger rows with reason in EARNER_REASONS (prize, mission,
              carsale): minigame and side-job prizes, mission pay. Not transfers (gift, bag, racepot: other
              players' money), not house income or sales (sale, vault_withdraw), not this board's own prizes (reason
              `board`). Each reason is also in money.js EARNINGS, so a cheat-flagged account earns none of it.
    wanted    (weekly)        "heat" this week, from what the server itself records: HEAT.job per paid job (a
              `mission` ledger row: you were in the crew and paid; cheated or failed jobs pay nothing and count
              nothing) + HEAT.arrest per arrest that cost at least the full $500 bail (an `arrest` ledger row; the
              browser can't make one cost less). The plan's "longest time at 5 stars" needs a clock the server doesn't
              have (stars live in the browser), so this board ranks what the police and the jobs record instead.
    landlords (never resets)  guarded homes held now, then total days held: shape ready, live: false until raids
              (stage 39.3-39.5) make holding a house mean something; rows are worked out but not shown.
    raiders   (weekly)        houses taken over, then raids defended: live: false, no rows until raids exist.

  Weekly reset: Monday 00:00 Arizona time (UTC-7 all year, no DST), from the World's clock. Each weekly board that is
  live pays its #1 of the week that just ended $25,000 (ledger reason `board`, source `board:<board>:<week>`, where
  <week> is that week's Monday in Arizona, e.g. 2026-12-21) once, on the first read after the week ends: the ledger's
  source is checked for every account first, so a later ban or admin flag can't make it pay a second player.
  Ties: the lower account id (the older account) ranks first. A board whose top value is 0 pays nobody.
  Weeks before BOARDS_START (the week this shipped) never pay; after a long sleep at most PAY_BACK weeks are settled.
  The winner's title ("Top Earner", "Most Wanted") shows next to their name on the boards for the week after.

  Refresh: computed on a read when the cached copy is older than REFRESH_MS (5 minutes) or from an earlier week
  (no timers, no alarms). The payout check runs only inside a refresh. The crown's online check is one small query
  per read (it must follow the leader going offline).
*/
import { EARNINGS } from "./money.js";
import { PROPERTY } from "../src/game/property-data.js";

export const REFRESH_MS = 5 * 60000;
export const TOP = 10;
export const PRIZE = 25000;
export const AZ_OFFSET_MS = 7 * 3600e3;               // Arizona: UTC-7, no daylight saving
export const DAY_MS = 86400000, WEEK_MS = 7 * DAY_MS;
export const ONLINE_MS = 5 * 60000;                   // a session seen this recently counts as online (GIVE.onlineMs)
export const BOARDS_START = Date.UTC(2026, 11, 21, 7); // Monday Dec 21 2026 00:00 Arizona: the first week that pays
export const PAY_BACK = 4;                            // most finished weeks settled on one read after a long sleep
export const HEAT = { job: 2, arrest: 1, fullBail: 500 };
export const EARNER_REASONS = ["prize", "mission", "carsale"];
for (const r of EARNER_REASONS) if (!EARNINGS.has(r)) throw new Error("leaderboards: " + r + " isn't an earning in money.js");

export const BOARDS = [
  { id: "networth", name: "Net worth", weekly: false, live: true, unit: "$" },
  { id: "earners", name: "Earners", weekly: true, live: true, unit: "$", title: "Top Earner" },
  { id: "wanted", name: "Most wanted", weekly: true, live: true, unit: "heat", title: "Most Wanted" },
  { id: "landlords", name: "Landlords", weekly: false, live: false, unit: "homes", note: "After raids" },
  { id: "raiders", name: "Raiders", weekly: true, live: false, unit: "raids", title: "Top Raider", note: "After raids" },
];
const BOARD = Object.fromEntries(BOARDS.map((b) => [b.id, b]));

// the Monday 00:00 Arizona (as UTC ms) of the week holding t, and its name (that Monday's date in Arizona)
export function weekStart(t) {
  const day = Math.floor((t - AZ_OFFSET_MS) / DAY_MS);   // days since Thu 1 Jan 1970 (Arizona)
  const dow = ((day + 3) % 7 + 7) % 7;                   // 0 = Monday
  return (day - dow) * DAY_MS + AZ_OFFSET_MS;
}
export const weekKey = (start) => new Date(start - AZ_OFFSET_MS).toISOString().slice(0, 10);

const rankRows = (rows) => rows.filter((r) => r.value > 0)
  .sort((a, b) => b.value - a.value || (b.v2 || 0) - (a.v2 || 0) || a.id - b.id)
  .map((r, i) => ({ ...r, rank: i + 1 }));

export class Leaderboards {
  // sql: the World's storage.sql; now(): ms (the World's clock); wallet: wallets() from money.js (pays the prizes)
  constructor(sql, now = Date.now, wallet = null) {
    this.sql = sql; this.now = now; this.wallet = wallet;
    this.cache = null;
    this.settled = new Set();   // "board:week" already paid or checked (no winner) since this object woke
    this.refreshes = 0;         // how many times the boards were worked out (the checks read it)
  }
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }
  // accounts that may be ranked: signed-up, not admin, not banned
  players() { return new Map(this.q("SELECT id, name FROM users WHERE admin = 0 AND banned = 0").map((r) => [Number(r.id), String(r.name)])); }

  /* ---------------- the boards ---------------- */
  networth(who = this.players()) {
    const v = new Map();
    const add = (id, n) => { id = Number(id); if (who.has(id)) v.set(id, (v.get(id) || 0) + Number(n || 0)); };
    for (const r of this.q("SELECT user_id, cash, bank FROM wallets")) add(r.user_id, Number(r.cash) + Number(r.bank));
    for (const r of this.q("SELECT user_id, SUM(cash) AS c FROM home_vaults GROUP BY user_id")) add(r.user_id, r.c);
    for (const r of this.q("SELECT user_id, prop_id, price FROM owned_properties")) {
      const p = PROPERTY[r.prop_id];
      add(r.user_id, p ? p.price : r.price);
    }
    for (const r of this.q("SELECT owner, SUM(value) AS v FROM vehicles WHERE status = 'registered' GROUP BY owner")) add(r.owner, r.v);
    return rankRows([...v].map(([id, value]) => ({ id, name: who.get(id), value })));
  }
  earners(from, to, who = this.players()) {
    const marks = EARNER_REASONS.map(() => "?").join(", ");
    const rows = this.q(`SELECT user_id, SUM(amount) AS v FROM ledger WHERE at >= ? AND at < ? AND reason IN (${marks}) AND amount > 0 GROUP BY user_id`,
      from, to, ...EARNER_REASONS);
    return rankRows(rows.filter((r) => who.has(Number(r.user_id))).map((r) => ({ id: Number(r.user_id), name: who.get(Number(r.user_id)), value: Number(r.v) })));
  }
  wanted(from, to, who = this.players()) {
    const heat = new Map();
    const add = (id, n) => { id = Number(id); if (who.has(id)) heat.set(id, (heat.get(id) || 0) + n); };
    for (const r of this.q("SELECT user_id, COUNT(*) AS n FROM ledger WHERE reason = 'mission' AND amount > 0 AND at >= ? AND at < ? GROUP BY user_id", from, to))
      add(r.user_id, HEAT.job * Number(r.n));
    for (const r of this.q("SELECT user_id, COUNT(*) AS n FROM ledger WHERE reason = 'arrest' AND amount <= ? AND at >= ? AND at < ? GROUP BY user_id", -HEAT.fullBail, from, to))
      add(r.user_id, HEAT.arrest * Number(r.n));
    return rankRows([...heat].map(([id, value]) => ({ id, name: who.get(id), value })));
  }
  // shape for after raids: guarded homes held now, then total days held (worked out, not shown while live: false)
  landlords(who = this.players()) {
    const t = this.now();
    const rows = this.q("SELECT user_id, COUNT(*) AS n, SUM(? - bought) AS held FROM owned_properties WHERE guarded = 1 GROUP BY user_id", t);
    return rankRows(rows.filter((r) => who.has(Number(r.user_id)))
      .map((r) => ({ id: Number(r.user_id), name: who.get(Number(r.user_id)), value: Number(r.n), v2: Math.floor(Number(r.held) / DAY_MS) })));
  }
  raiders() { return []; }   // 39.3-39.5: houses taken over, then raids defended (no raid tables yet)

  board(id, from, to, who) {
    if (id === "networth") return this.networth(who);
    if (id === "earners") return this.earners(from, to, who);
    if (id === "wanted") return this.wanted(from, to, who);
    if (id === "landlords") return this.landlords(who);
    return this.raiders(from, to, who);
  }

  /* ---------------- weekly prizes ---------------- */
  // pay each live weekly board's #1 for every finished week not yet paid (once per board and week, whoever it was)
  settle(t = this.now()) {
    const paid = [];
    if (!this.wallet) return paid;
    const cur = weekStart(t), first = Math.max(BOARDS_START, cur - PAY_BACK * WEEK_MS);
    for (let w = first; w < cur; w += WEEK_MS) {
      for (const b of BOARDS) {
        if (!b.weekly || !b.live) continue;
        const source = `board:${b.id}:${weekKey(w)}`;
        if (this.settled.has(source)) continue;
        if (this.q("SELECT 1 FROM ledger WHERE reason = 'board' AND source = ? LIMIT 1", source).length) { this.settled.add(source); continue; }
        const top = this.board(b.id, w, w + WEEK_MS)[0];
        if (!top) { this.settled.add(source); continue; }
        try {
          this.wallet.change(top.id, PRIZE, "board", source);
          paid.push({ board: b.id, week: weekKey(w), id: top.id, name: top.name, amount: PRIZE });
          this.settled.add(source);
        } catch (e) { /* not paid (e.g. the account is gone): tried again on the next refresh */ }
      }
    }
    return paid;
  }
  // last week's winners: { userId: title } (from the ledger, so it survives the object sleeping)
  titles(t = this.now()) {
    const key = weekKey(weekStart(t) - WEEK_MS), out = new Map();
    for (const b of BOARDS) {
      if (!b.weekly || !b.title) continue;
      for (const r of this.q("SELECT user_id FROM ledger WHERE reason = 'board' AND source = ?", `board:${b.id}:${key}`))
        if (!out.has(Number(r.user_id))) out.set(Number(r.user_id), b.title);
    }
    return out;
  }

  /* ---------------- the cached copy ---------------- */
  refresh(force = false) {
    const t = this.now(), week = weekStart(t);
    if (!force && this.cache && this.cache.week === week && t - this.cache.at < REFRESH_MS && t >= this.cache.at) return this.cache;
    const paid = this.settle(t);
    const who = this.players();
    const boards = {};
    for (const b of BOARDS) boards[b.id] = this.board(b.id, week, week + WEEK_MS, who);
    const titles = this.titles(t);
    for (const id of [...titles.keys()]) if (!who.has(id)) titles.delete(id);   // a winner since made admin or banned
    this.refreshes++;
    this.cache = { at: t, week, boards, titles, paid };
    return this.cache;
  }

  // is this account online now (a session seen in the last ONLINE_MS)
  online(id) { return !!this.q("SELECT 1 FROM sessions WHERE user_id = ? AND seen >= ? LIMIT 1", id, this.now() - ONLINE_MS).length; }

  // what /api/boards answers; u = the signed-in account ({ id, name, admin }) or null
  read(u = null) {
    const c = this.refresh();
    const nameOf = new Map();
    for (const rows of Object.values(c.boards)) for (const r of rows) nameOf.set(r.id, r.name);
    const title = (id) => c.titles.get(id);
    const row = (r) => ({ rank: r.rank, name: r.name, value: r.value, ...(title(r.id) ? { title: title(r.id) } : {}) });
    const boards = BOARDS.map((b) => {
      const rows = b.live ? c.boards[b.id] : [];
      const mine = u && !u.admin ? rows.find((r) => r.id === u.id) : null;
      return { id: b.id, name: b.name, weekly: b.weekly, live: b.live, unit: b.unit, ...(b.note ? { note: b.note } : {}),
        top: rows.slice(0, TOP).map(row), count: rows.length, me: mine ? { rank: mine.rank, value: mine.value } : null };
    });
    const lead = c.boards.networth[0];
    const titles = {};
    for (const [id, tt] of c.titles) { const n = nameOf.get(id) || this.players().get(id); if (n) titles[n] = tt; }
    return { ok: true, at: c.at, week: weekKey(c.week), resetsAt: c.week + WEEK_MS, boards,
      crown: lead && this.online(lead.id) ? lead.name : null, titles };
  }
}
