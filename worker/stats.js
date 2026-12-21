/*
  Online plan 40.5: your own stats (MENU > ONLINE > STATS, src/ui/StatsScreen.jsx), read from what the server already
  records. Nothing is stored here and the browser never sends a number: every figure is a query on the World's tables.

  Route (world.js): /api/stats { token } -> { ok, name, since, weekStart, jobs, earned: { week, total }, biggest,
    homes: [{ id, name, kind }], cars, craft, guns: [ids], rep: { contact: { level, xp, floor, next } }, deaths, arrests }
    (401 signed out; guests never call it)

    jobs      jobs you finished and were paid for, as leader or crew (mission_xp.jobs: cheated jobs don't count)
    earned    money earned from play: ledger rows with a reason in leaderboards.js EARNER_REASONS (prize, mission,
              carsale: a sell-back or a chop shop sale), this week (from Monday 00:00 Arizona, the boards' week) and in all. The same rule as the Earners
              board, so the two never disagree. Not transfers, sales, refunds or house income.
    biggest   the largest single earning row: { amount, what, at } (what: the job's name or the prize kind)
    homes     the homes you own now (owned_properties; the motel room everyone has isn't listed)
    cars      registered cars; craft: registered boats and helicopters (vehicles.status = 'registered')
    guns      the guns you own (owned_weapons)
    rep       reputation per contact (worker/missions.js repXp, the same sums the job board shows)
    deaths    deaths and arrests reported to the server (33.5 / 36.4: each event once, a free one included)
    arrests
    since     when the account was made (users.created). Play time isn't recorded by the server, so it isn't shown.
*/
import { EARNER_REASONS, weekStart } from "./leaderboards.js";
import { CONTACT_IDS, missionById } from "../src/game/missions/catalogue.js";
import { repProgress } from "../src/game/missions/contacts.js";
import { PROPERTY } from "../src/game/property-data.js";
import { CARS_ONLY } from "./vehicles.js";

const IN = `(${EARNER_REASONS.map((r) => `'${r}'`).join(", ")})`;

export class Stats {
  // sql: the World's storage.sql; now(): ms; missions: worker/missions.js Missions (reputation sums)
  constructor(sql, now = Date.now, missions = null) { this.sql = sql; this.now = now; this.missions = missions; }
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }
  n(query, ...b) { const r = this.q(query, ...b)[0]; return r ? Number(Object.values(r)[0]) || 0 : 0; }

  // the event ids of one kind of loss: ledger rows (a loss that took money) and weapon_losses rows (every report)
  losses(uid, kind) {
    const ids = new Set(this.q("SELECT source FROM ledger WHERE user_id = ? AND reason = ?", uid, kind).map((r) => r.source));
    for (const r of this.q("SELECT event_id FROM weapon_losses WHERE user_id = ? AND kind = ?", uid, kind)) ids.add(r.event_id);
    return ids.size;
  }

  // what a ledger row was for, in words
  what(row) {
    const [head, ref] = String(row.source).split(":");
    if (row.reason === "mission") {
      if (head === "daily") return "Daily challenge";
      const m = this.q("SELECT mission_id FROM missions WHERE ref = ?", ref)[0], d = m && missionById(m.mission_id);
      return d ? d.name : "A job";
    }
    if (row.reason === "carsale") return head === "chop" ? "Chop shop" : "Car sale";   // a chop shop sale or a sell-back
    return head || row.reason;
  }

  read(u) {
    const uid = u.id, t = this.now(), wk = weekStart(t);
    const user = this.q("SELECT name, created FROM users WHERE id = ?", uid)[0] || {};
    const jobs = this.n("SELECT jobs FROM mission_xp WHERE user_id = ?", uid);
    const total = this.n(`SELECT COALESCE(SUM(amount), 0) AS s FROM ledger WHERE user_id = ? AND amount > 0 AND reason IN ${IN}`, uid);
    const week = this.n(`SELECT COALESCE(SUM(amount), 0) AS s FROM ledger WHERE user_id = ? AND amount > 0 AND reason IN ${IN} AND at >= ?`, uid, wk);
    const top = this.q(`SELECT reason, source, amount, at FROM ledger WHERE user_id = ? AND amount > 0 AND reason IN ${IN} ORDER BY amount DESC, id ASC LIMIT 1`, uid)[0];
    const homes = this.q("SELECT prop_id FROM owned_properties WHERE user_id = ? ORDER BY bought, prop_id", uid)
      .map((r) => PROPERTY[r.prop_id]).filter((p) => p && p.kind !== "motel").map((p) => ({ id: p.id, name: p.name, kind: p.kind }));
    const cars = this.n(`SELECT COUNT(*) AS n FROM vehicles WHERE owner = ? AND status = 'registered' AND ${CARS_ONLY}`, uid);
    const allReg = this.n("SELECT COUNT(*) AS n FROM vehicles WHERE owner = ? AND status = 'registered'", uid);
    const guns = this.q("SELECT weapon FROM owned_weapons WHERE user_id = ? ORDER BY weapon", uid).map((r) => r.weapon);
    const xp = this.missions ? this.missions.repXp(uid) : {};
    const rep = Object.fromEntries(CONTACT_IDS.map((id) => [id, repProgress(xp[id] || 0)]));
    return {
      ok: true, name: user.name || u.name, since: Number(user.created) || null, weekStart: wk, jobs,
      earned: { week, total },
      biggest: top ? { amount: Number(top.amount), what: this.what(top), at: Number(top.at) } : null,
      homes, cars, craft: allReg - cars, guns, rep,
      deaths: this.losses(uid, "death"), arrests: this.losses(uid, "arrest"),
    };
  }
}
