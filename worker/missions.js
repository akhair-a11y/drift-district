/*
  Online plan 37.1: missions on the server (PLAN.md "Missions", "Playing missions with friends").
  The mission data lives in src/game/missions/catalogue.js (shared with the game); this module reserves a mission,
  hands out a mission token, checks the result and pays. The server decides money: the browser only says what
  happened (loot taken, bonus flags, cheats on), and every number is checked against the mission's own limits.

  Routes (world.js, signed in only; JSON { ok, ... } or { ok: false, error }):
    /api/mission/start  { token, id, crew?: [names], split?: { name: pct } }
                        -> { ok, mtoken, ref, id, started, expires, crew } (mtoken is shown once, only to the leader)
    /api/mission/accept { token, ref, accept }   an invited crew member joins (or declines) a running mission
    /api/mission/finish { token, mtoken, result: { loot, flags, cheats, time } }
                        -> { ok, total, shares: { name: $ }, xp, cooldownUntil }   pays ONCE
    /api/mission/fail   { token, mtoken? }  the leader ends it (no pay); a crew member leaves it (no share)
    /api/mission/status { token }  -> { ok, now, name, active, invites, cooldowns, xp, jobs, rep, missions: [{ id, status, until, need }] }

  Tokens: 32 random bytes (hex), only the SHA-256 is stored. Each reservation also has a public `ref` (12 hex) that
  crew invites and the ledger use, so no live token is ever written to the ledger, a log or a backup.
  Payout: base = payout.min + loot (loot <= limits.maxLoot), capped at payout.max; bonus flags listed in the data add
  their rate; then +25% per extra accepted player (capped at 4, crew-rules.js scaleForCrew); split evenly or by the
  leader's split (>= 15% each, sums to 100; crew-rules.js). Each share goes to its own wallet:
  wallets().change(uid, share, "mission", "mission:<ref>:<uid>") (the ledger's unique source makes a repeat impossible).
  Cooldowns per player and mission (5-60 real minutes, from the data). XP per account (mission_xp).
  A reservation expires after the mission's max time + 2 minutes (the disconnect hold); an expired one pays nothing.
  Cheats on: the mission finishes with no pay and no XP (33.5 adds the server's own cheat rule).
  Test missions (`test: true` in the data) only start when allowTest is on (the checks; never on the live world).
  37.5: the real jobs BOUNTY BOARD, LAST STAND and the Meridian Job (src/game/missions/data/existing.js) start on the
  live world; their loot must also be a whole number of the job's `lootStep` (marks, waves, bags).

  37.3 robbery houses (src/game/missions/data/houses-1.js): `respawn` (minutes): one crew at a time (start refuses
  others, status "taken"), and after a paid finish nobody can start it for that long (the loot comes back);
  `flagEvery: { night: 12 }`: the night bonus (the browser's game clock) counts once per 12 minutes per leader, a
  repeat is dropped and logged as flag_capped.

  37.2 reputation (src/game/missions/contacts.js): each job names its contact and may need a reputation level
  (`minRep`, 1-5). A finished, paid job earns its contact reputation XP (`repXp`, default the job's XP) for every
  member in it; the amount and the contact are written into that job's `result` at the time it pays, so the XP a
  player earned never changes when the data is rebalanced later. Reputation per contact = the sum over the jobs the
  player finished in (leader or accepted, not cheated). No new table. Start refuses a job whose minRep is above the
  leader's level with that contact; status returns { rep: { contact: { level, xp, floor, next } } } and lists gated
  jobs as { status: "locked", need }; finish returns the leader's new standing and the calls a level-up makes.

  38.7 heists (src/game/missions/data/heists.js): a finale with `requires: { jobs, within }` starts only once the
  leader finished each of those prep jobs (as leader or accepted crew, no cheats) in the last `within` minutes and
  since their own last finished finale of it (data/heists.js prepStatus); status adds `prep: { done, missing, of,
  until }` to its row. No new table: the finished preps are mission rows.
  38.6 daily challenges (src/game/missions/daily.js): three a day per player, picked by a seeded shuffle of the account
  and the Arizona day (UTC-7) among the challenges the player's reputation at the day's start opens. Progress is
  counted here from this server's own records of that day: finished, paid, not cheated missions the player was in
  (leader or accepted; the checked loot and flags, the crew size) and the ledger's prizes and race pots. Complete:
  paid once, wallets().change(uid, reward, "mission", "daily:<day>:<id>"). status returns { daily: { day, resetAt,
  list: [{ id, text, reward, need, have, done, paid }] } } (counts only); /api/mission/daily { token } pays every one
  that's done and not yet paid (the game asks as soon as a status shows one done) and answers the same with `paidNow`.
  No table: the set is worked out again on each call, the ledger keeps what was paid.
*/
import { sha256 } from "./accounts.js";
import { CONTACT_IDS, MISSION_LIMITS, allMissions, crewOnlyOf, missionById } from "../src/game/missions/catalogue.js";
import { callsFor, contactName, levelsOf, minRepOf, repProgress, repXpOf } from "../src/game/missions/contacts.js";
import { prepStatus } from "../src/game/missions/data/heists.js";
import { computeEligiblePayoutSplit, computePayoutSplit, scaleForCrew, validateMissionStart } from "../src/game/missions/crew-rules.js";
import { dailyById, dailyDay, dailyHave, dayStartMs, nextResetMs, pickDaily } from "../src/game/missions/daily.js";

export const MISSIONS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS missions (
    ref TEXT PRIMARY KEY,             -- public id (invites, ledger source)
    token_hash TEXT NOT NULL UNIQUE,  -- SHA-256 of the mission token; the token itself is never stored
    mission_id TEXT NOT NULL,
    leader_id INTEGER NOT NULL,
    split TEXT,                       -- JSON { name: pct } set by the leader at the start, or NULL (even split)
    started INTEGER NOT NULL,
    expires INTEGER NOT NULL,         -- started + max time + the 2-minute hold
    state TEXT NOT NULL,              -- running | done | failed | expired
    ended INTEGER,
    total INTEGER,                    -- what was paid in all (after the crew bonus)
    result TEXT                       -- JSON of the checked result (loot, flags, cheats)
  );
  CREATE INDEX IF NOT EXISTS missions_state ON missions(state, expires);
  CREATE TABLE IF NOT EXISTS mission_members (
    ref TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    status TEXT NOT NULL,             -- leader | invited | accepted | declined | left
    share INTEGER,                    -- what this member was paid
    PRIMARY KEY (ref, user_id)
  );
  CREATE INDEX IF NOT EXISTS mission_members_user ON mission_members(user_id, status);
  CREATE TABLE IF NOT EXISTS mission_cooldowns (
    user_id INTEGER NOT NULL,
    mission_id TEXT NOT NULL,
    until INTEGER NOT NULL,
    PRIMARY KEY (user_id, mission_id)
  );
  CREATE TABLE IF NOT EXISTS mission_xp (
    user_id INTEGER PRIMARY KEY,
    xp INTEGER NOT NULL,
    jobs INTEGER NOT NULL             -- missions finished and paid
  );
  CREATE TABLE IF NOT EXISTS mission_log (
    id INTEGER PRIMARY KEY,
    at INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    ref TEXT,
    mission_id TEXT,
    kind TEXT NOT NULL,               -- too_fast | too_much_loot | bad_result | not_leader | replay | expired | crew_short | pay_failed
    detail TEXT                       -- JSON, never a token
  );
  CREATE INDEX IF NOT EXISTS mission_log_at ON mission_log(at);
`;

const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const IN = ["leader", "accepted"];   // statuses that count as "in the mission"
const mmss = (ms) => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

export class Missions {
  // sql: ctx.storage.sql; now: () => ms; wallet: worker/money.js wallets(); opts.allowTest: test missions may start
  constructor(sql, now = () => Date.now(), wallet = null, opts = {}) {
    this.sql = sql; this.now = now; this.wallet = wallet; this.allowTest = !!opts.allowTest;
  }
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }

  log(userId, ref, missionId, kind, detail) {
    this.q("INSERT INTO mission_log (at, user_id, ref, mission_id, kind, detail) VALUES (?, ?, ?, ?, ?, ?)",
      this.now(), userId, ref || null, missionId || null, kind, detail === undefined ? null : JSON.stringify(detail).slice(0, 500));
  }
  // running reservations past their hold end as expired (no pay, no cooldown)
  sweep() { this.q("UPDATE missions SET state = 'expired', ended = ? WHERE state = 'running' AND expires < ?", this.now(), this.now()); }
  open(def) { return !!def && (!def.test || this.allowTest); }
  busy(userId) {   // the running mission this account is in, or null
    return this.q(`SELECT m.* FROM missions m JOIN mission_members k ON k.ref = m.ref
      WHERE k.user_id = ? AND k.status IN ('leader', 'accepted') AND m.state = 'running' LIMIT 1`, userId)[0] || null;
  }
  cooldown(userId, missionId) {
    const r = this.q("SELECT until FROM mission_cooldowns WHERE user_id = ? AND mission_id = ?", userId, missionId)[0];
    return r && r.until > this.now() ? r.until : 0;
  }
  members(ref) { return this.q("SELECT user_id, name, status, share FROM mission_members WHERE ref = ? ORDER BY rowid", ref); }
  // 37.2: reputation XP per contact, from the jobs this account finished in ({ fixer: 1200, ... }, every contact)
  // (38.6: `before`, a server time: only jobs that ended before it, for the daily set's reputation at the day's start)
  repXp(userId, before = 0) {
    const out = Object.fromEntries(CONTACT_IDS.map((id) => [id, 0]));
    const rows = this.q(`SELECT m.mission_id, m.result FROM missions m JOIN mission_members k ON k.ref = m.ref
      WHERE k.user_id = ? AND k.status IN ('leader', 'accepted') AND m.state = 'done'${before ? " AND m.ended < ?" : ""}`, ...(before ? [userId, before] : [userId]));
    for (const r of rows) {
      let res = null;
      try { res = JSON.parse(r.result || "null"); } catch { /* a bad row earns nothing */ }
      if (!res || res.cheats) continue;
      const def = missionById(r.mission_id);
      const contact = typeof res.contact === "string" ? res.contact : def && def.contact;
      const xp = Number.isSafeInteger(res.rep) ? res.rep : repXpOf(def);
      if (Object.hasOwn(out, contact) && xp > 0) out[contact] += xp;
    }
    return out;
  }
  levels(userId) { return levelsOf(this.repXp(userId)); }
  // 37.3: a job with `respawn` (a robbery house) is one crew's at a time, and after it pays its loot is gone for
  // `respawn` real minutes, for everyone: when it's back (0 = now), and who else holds it now (a running reservation)
  respawnUntil(def) {
    if (!def || !def.respawn) return 0;
    const r = this.q("SELECT MAX(ended) AS t FROM missions WHERE mission_id = ? AND state = 'done'", def.id)[0];
    const until = r && r.t ? r.t + def.respawn * 60000 : 0;
    return until > this.now() ? until : 0;
  }
  heldBy(def) {
    if (!def || !def.respawn) return null;
    return this.q("SELECT ref, leader_id FROM missions WHERE mission_id = ? AND state = 'running' LIMIT 1", def.id)[0] || null;
  }
  // 37.3: did this leader already get `flag` paid on a job that ended in the last `mins` real minutes (flagEvery)
  flagRecently(leaderId, flag, mins) {
    for (const r of this.q("SELECT result FROM missions WHERE leader_id = ? AND state = 'done' AND ended > ?", leaderId, this.now() - mins * 60000)) {
      let res = null;
      try { res = JSON.parse(r.result || "null"); } catch { /* a bad row: no flags */ }
      if (res && !res.cheats && Array.isArray(res.flags) && res.flags.includes(flag)) return true;
    }
    return false;
  }

  // 38.7: a heist finale's preps for this account (null for a job with none): the latest finish of each prep and of
  // the finale itself inside the window (cheated preps don't count; any finished finale uses the preps up)
  preps(def, userId) {
    const R = def && def.requires;
    if (!R) return null;
    const ids = [...R.jobs, def.id], at = {};
    const rows = this.q(`SELECT m.mission_id, m.ended, m.result FROM missions m JOIN mission_members k ON k.ref = m.ref
      WHERE k.user_id = ? AND k.status IN ('leader', 'accepted') AND m.state = 'done' AND m.ended > ? AND m.mission_id IN (${ids.map(() => "?").join(", ")})`,
    userId, this.now() - R.within * 60000, ...ids);
    for (const r of rows) {
      let res = null;
      try { res = JSON.parse(r.result || "null"); } catch { /* a bad row counts as nothing */ }
      if (r.mission_id !== def.id && (!res || res.cheats)) continue;
      at[r.mission_id] = Math.max(at[r.mission_id] || 0, r.ended);
    }
    return prepStatus(def, at, at[def.id] || 0, this.now());
  }
  // 38.6: the day's three challenges for this account, counted from this server's records; pay: each one done and
  // not yet paid is paid now, once. Returns { day, resetAt, list: [{ id, text, reward, need, have, done, paid }],
  // paidNow: [{ id, text, reward }] }
  daily(userId, pay = false) {
    const t = this.now(), day = dailyDay(t), from = dayStartMs(t), to = nextResetMs(t);
    const picks = pickDaily(userId, day, levelsOf(this.repXp(userId, from))).map(dailyById).filter(Boolean);
    const runs = [];
    for (const r of this.q(`SELECT m.ref, m.mission_id, m.result FROM missions m JOIN mission_members k ON k.ref = m.ref
      WHERE k.user_id = ? AND k.status IN ('leader', 'accepted') AND m.state = 'done' AND m.ended >= ? AND m.ended < ?`, userId, from, to)) {
      let res = null;
      try { res = JSON.parse(r.result || "null"); } catch { /* a bad row counts for nothing */ }
      if (!res || res.cheats) continue;
      const crew = this.q("SELECT COUNT(*) AS n FROM mission_members WHERE ref = ? AND status IN ('leader', 'accepted')", r.ref)[0].n;
      runs.push({ id: r.mission_id, loot: Number(res.loot) || 0, flags: Array.isArray(res.flags) ? res.flags : [], crew });
    }
    let prizes = [], paidSet = new Set();
    try {   // (the ledger is the wallets' table: none without money)
      prizes = this.q("SELECT reason, source FROM ledger WHERE user_id = ? AND reason IN ('prize', 'racepot') AND at >= ? AND at < ?", userId, from, to)
        .map((p) => ({ reason: p.reason, kind: String(p.source).split(":")[0] }));
      paidSet = new Set(this.q("SELECT source FROM ledger WHERE user_id = ? AND reason = 'mission' AND source LIKE ?", userId, `daily:${day}:%`).map((p) => p.source));
    } catch { /* no ledger yet */ }
    const records = { runs, prizes }, paidNow = [];
    const list = picks.map((c) => {
      const have = dailyHave(c, records), done = have >= c.need, src = `daily:${day}:${c.id}`;
      let paid = paidSet.has(src), held = false;
      if (pay && done && !paid && this.wallet) {
        try { this.wallet.change(userId, c.reward, "mission", src); paid = true; paidNow.push({ id: c.id, text: c.text, reward: c.reward }); }
        catch (e) { if (/already/i.test(String(e.message || e))) paid = true; else held = true; }   // (33.5 cheat flag on: paid once it's off)
      }
      return { id: c.id, text: c.text, reward: c.reward, need: c.need, have: Math.min(have, c.need), done, paid, ...(held ? { held } : {}) };
    });
    return { day, resetAt: to, list, paidNow };
  }

  async handle(path, b, u) {
    switch (path) {
      case "/api/mission/start": return this.start(u, b);
      case "/api/mission/accept": return this.accept(u, b);
      case "/api/mission/finish": return this.finish(u, b);
      case "/api/mission/fail": return this.fail(u, b);
      case "/api/mission/status": return this.status(u);
      case "/api/mission/daily": { this.sweep(); const d = this.daily(u.id, true); return { ok: true, ...d }; }   // 38.6: pay what's done
      default: return { ok: false, error: "unknown" };
    }
  }

  async start(u, b) {
    const mtoken = hex(32), th = await sha256(mtoken), ref = hex(6);
    // no await from here on: the Durable Object runs the checks and the reservation as one step
    this.sweep();
    const def = missionById(b.id);
    if (!def || !this.open(def)) return { ok: false, error: "No such job." };
    if (this.busy(u.id)) return { ok: false, error: "You're already on a job." };
    const cd = this.cooldown(u.id, def.id);
    if (cd) return { ok: false, error: `You can do this job again in ${mmss(cd - this.now())}.`, cooldownUntil: cd };
    // 37.3: a house is one crew's at a time, and once robbed its loot comes back after `respawn` minutes
    if (this.heldBy(def)) return { ok: false, error: "Another crew is on this job right now.", taken: true };
    const back = this.respawnUntil(def);
    if (back) return { ok: false, error: `Nothing left to take there yet. Back in ${mmss(back - this.now())}.`, cooldownUntil: back };
    // 37.2: the leader needs the job's reputation level with its contact (the crew rides on the leader's standing)
    const need = minRepOf(def);
    if (need > 1 && this.levels(u.id)[def.contact] < need)
      return { ok: false, error: `You need Rep ${need} with ${contactName(def.contact)} for this job.`, need, contact: def.contact };
    // 38.7: a heist finale needs the leader's prep jobs done first
    const pr = this.preps(def, u.id);
    if (pr && pr.missing.length)
      return { ok: false, error: `Do the prep jobs first: ${pr.missing.map((id) => (missionById(id) || {}).name || id).join(", ")}.`, preps: pr };
    // the crew: the leader first, then the invited names (each must be a real, free account)
    const names = [u.name];
    const ids = [u.id];
    const raw = Array.isArray(b.crew) ? b.crew : [];
    if (raw.length > 8) return { ok: false, error: "Too many players." };
    for (const n of raw) {
      if (typeof n !== "string") return { ok: false, error: "Bad crew list." };
      const row = this.q("SELECT id, name, banned FROM users WHERE name_key = ?", n.toLowerCase())[0];
      if (!row || row.banned) return { ok: false, error: `No player called ${n}.` };
      if (ids.includes(row.id)) continue;
      ids.push(row.id); names.push(row.name);
    }
    const v = validateMissionStart({ crewIds: names, crewOnly: crewOnlyOf(def), isHeist: !!def.heist });
    if (!v.ok) return { ok: false, error: v.error };
    if (names.length < def.crew.min) return { ok: false, error: `This job needs at least ${def.crew.min} players.` };
    if (names.length > def.crew.max) return { ok: false, error: `This job takes at most ${def.crew.max} players.` };
    for (let i = 1; i < ids.length; i++) {
      if (this.busy(ids[i])) return { ok: false, error: `${names[i]} is already on a job.` };
      if (this.cooldown(ids[i], def.id)) return { ok: false, error: `${names[i]} can't do this job again yet.` };
    }
    let split = null;
    if (b.split != null) {
      // keyed by name as typed; matched to the crew's real names (not case-sensitive)
      if (typeof b.split !== "object" || Array.isArray(b.split)) return { ok: false, error: "Bad split." };
      split = {};
      for (const [k, pct] of Object.entries(b.split)) {
        const name = names.find((n) => n.toLowerCase() === String(k).toLowerCase());
        if (!name) return { ok: false, error: `${k} isn't in the crew.` };
        split[name] = pct;
      }
      const s = computePayoutSplit(def.payout.max, names, split);
      if (!s.ok) return { ok: false, error: s.error };
    }
    const t = this.now(), expires = t + Math.round(def.limits.maxTime * 1000) + MISSION_LIMITS.holdMs;
    this.q("INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state) VALUES (?, ?, ?, ?, ?, ?, ?, 'running')",
      ref, th, def.id, u.id, split ? JSON.stringify(split) : null, t, expires);
    ids.forEach((id, i) => this.q("INSERT INTO mission_members (ref, user_id, name, status) VALUES (?, ?, ?, ?)", ref, id, names[i], i ? "invited" : "leader"));
    return { ok: true, mtoken, ref, id: def.id, started: t, expires, crew: names.map((n, i) => ({ name: n, status: i ? "invited" : "leader" })), now: t };
  }

  accept(u, b) {
    this.sweep();
    const ref = typeof b.ref === "string" ? b.ref : "";
    const m = this.q("SELECT * FROM missions WHERE ref = ?", ref)[0];
    const me = m && this.q("SELECT status FROM mission_members WHERE ref = ? AND user_id = ?", ref, u.id)[0];
    if (!m || !me) return { ok: false, error: "No such invite." };
    if (m.state !== "running") return { ok: false, error: "That job is over." };
    if (me.status !== "invited") return { ok: false, error: me.status === "accepted" ? "You're already in." : "That invite is closed." };
    if (!b.accept) { this.q("UPDATE mission_members SET status = 'declined' WHERE ref = ? AND user_id = ?", ref, u.id); return { ok: true, declined: true }; }
    if (this.busy(u.id)) return { ok: false, error: "You're already on a job." };
    if (this.cooldown(u.id, m.mission_id)) return { ok: false, error: "You can't do this job again yet." };
    this.q("UPDATE mission_members SET status = 'accepted' WHERE ref = ? AND user_id = ?", ref, u.id);
    return { ok: true, ref, id: m.mission_id, started: m.started, expires: m.expires };
  }

  async finish(u, b) {
    const mtoken = typeof b.mtoken === "string" ? b.mtoken : "";
    if (!/^[0-9a-f]{64}$/.test(mtoken)) return { ok: false, error: "Mission token required." };
    const th = await sha256(mtoken);
    // no await from here on
    this.sweep();
    const m = this.q("SELECT * FROM missions WHERE token_hash = ?", th)[0];
    if (!m) return { ok: false, error: "Mission token required." };
    if (m.leader_id !== u.id) { this.log(u.id, m.ref, m.mission_id, "not_leader"); return { ok: false, error: "Only the leader can finish the job." }; }
    if (m.state !== "running") {
      this.log(u.id, m.ref, m.mission_id, m.state === "expired" ? "expired" : "replay", { state: m.state });
      return { ok: false, error: m.state === "expired" ? "The job ran out of time." : "This job is already over.", state: m.state };
    }
    const def = missionById(m.mission_id);
    if (!def) return { ok: false, error: "No such job." };
    const r = b.result && typeof b.result === "object" ? b.result : {};
    const loot = r.loot === undefined ? 0 : r.loot;
    if (!Number.isSafeInteger(loot) || loot < 0) { this.log(u.id, m.ref, def.id, "bad_result", { loot }); return { ok: false, error: "That result doesn't add up." }; }
    const elapsed = this.now() - m.started;
    if (elapsed < def.limits.minTime * 1000) {
      this.log(u.id, m.ref, def.id, "too_fast", { elapsed, min: def.limits.minTime * 1000 });
      return { ok: false, error: "That was impossibly fast.", retryIn: Math.ceil((def.limits.minTime * 1000 - elapsed) / 1000) };
    }
    if (loot > def.limits.maxLoot) {
      this.log(u.id, m.ref, def.id, "too_much_loot", { loot, max: def.limits.maxLoot });
      return { ok: false, error: "That's more loot than the job holds." };
    }
    // 37.5: a job whose loot comes in fixed amounts (marks, waves, bags) only takes whole numbers of them
    if (def.lootStep && loot % def.lootStep) { this.log(u.id, m.ref, def.id, "bad_result", { loot, step: def.lootStep }); return { ok: false, error: "That result doesn't add up." }; }
    // a crew-only job needs its minimum crew to have joined at some point (members who later left count)
    const joined = this.members(m.ref).filter((k) => k.status === "leader" || k.status === "accepted" || k.status === "left").length;
    if (crewOnlyOf(def) && joined < def.crew.min) {
      this.log(u.id, m.ref, def.id, "crew_short", { joined, min: def.crew.min });
      return { ok: false, error: `This job needs at least ${def.crew.min} players.` };
    }
    let flags = Array.isArray(r.flags) ? [...new Set(r.flags.filter((f) => typeof f === "string" && Object.hasOwn(def.bonuses, f)))] : [];
    // 37.3: a flag the server can't check (night: the game clock is the browser's) counts at most once every
    // flagEvery[flag] real minutes per leader; a repeat inside that time is dropped (and logged), the rest still pays
    for (const [f, mins] of Object.entries(def.flagEvery || {})) {
      if (flags.includes(f) && this.flagRecently(m.leader_id, f, mins)) { flags = flags.filter((x) => x !== f); this.log(u.id, m.ref, def.id, "flag_capped", { flag: f, mins }); }
    }
    const cheats = !!r.cheats;
    const crew = this.members(m.ref).filter((k) => IN.includes(k.status));
    const names = crew.map((k) => k.name);
    // the total: base + loot (capped), bonus flags, then the crew bonus for the players actually in it
    const rate = flags.reduce((s, f) => s + def.bonuses[f], 0);
    const base = Math.round(Math.min(def.payout.max, def.payout.min + loot) * (1 + rate));
    const total = cheats ? 0 : scaleForCrew(base, 0, names.length).payout;
    const all = this.members(m.ref).map((k) => k.name);
    const state = { memberIds: all, members: Object.fromEntries(this.members(m.ref).map((k) => [k.name, { eligible: IN.includes(k.status) }])) };
    const split = computeEligiblePayoutSplit(state, total, m.split ? JSON.parse(m.split) : null);
    if (!split.ok) return { ok: false, error: split.error };
    const before = this.levels(m.leader_id);
    const rep = cheats ? 0 : repXpOf(def);   // 37.2: reputation with the contact, frozen into the result as it pays
    const got = this.q("UPDATE missions SET state = 'done', ended = ?, total = ?, result = ? WHERE ref = ? AND state = 'running' RETURNING ref",
      this.now(), total, JSON.stringify({ loot, flags, cheats, contact: def.contact, rep }), m.ref);
    if (!got.length) return { ok: false, error: "This job is already over." };
    const until = this.now() + def.cooldown * 60000;
    const shares = {};
    for (const k of crew) {
      const share = split.shares[k.name] || 0;
      shares[k.name] = share;
      if (share > 0 && this.wallet) {
        try { this.wallet.change(k.user_id, share, "mission", `mission:${m.ref}:${k.user_id}`); }
        catch (e) { this.log(k.user_id, m.ref, def.id, "pay_failed", { share, error: String(e.message || e).slice(0, 80) }); }
      }
      this.q("UPDATE mission_members SET share = ? WHERE ref = ? AND user_id = ?", share, m.ref, k.user_id);
      this.q("INSERT INTO mission_cooldowns (user_id, mission_id, until) VALUES (?, ?, ?) ON CONFLICT(user_id, mission_id) DO UPDATE SET until = excluded.until", k.user_id, def.id, until);
      if (!cheats) this.q("INSERT INTO mission_xp (user_id, xp, jobs) VALUES (?, ?, 1) ON CONFLICT(user_id) DO UPDATE SET xp = xp + excluded.xp, jobs = jobs + 1", k.user_id, def.xp);
    }
    const xpNow = this.repXp(m.leader_id), after = levelsOf(xpNow);
    return { ok: true, id: def.id, ref: m.ref, total, shares, xp: cheats ? 0 : def.xp, cheats, cooldownUntil: until,
      rep: { contact: def.contact, gained: rep, ...repProgress(xpNow[def.contact]) }, calls: callsFor(before, after, (d) => this.open(d)) };
  }

  async fail(u, b) {
    const mtoken = typeof b.mtoken === "string" && /^[0-9a-f]{64}$/.test(b.mtoken) ? b.mtoken : "";
    const th = mtoken ? await sha256(mtoken) : "";
    this.sweep();
    const m = th ? this.q("SELECT * FROM missions WHERE token_hash = ?", th)[0] : this.busy(u.id);
    if (!m || m.state !== "running") return { ok: false, error: "You're not on a job." };
    if (m.leader_id === u.id) {
      this.q("UPDATE missions SET state = 'failed', ended = ? WHERE ref = ? AND state = 'running'", this.now(), m.ref);
      return { ok: true, failed: true, ref: m.ref };
    }
    const me = this.q("SELECT status FROM mission_members WHERE ref = ? AND user_id = ?", m.ref, u.id)[0];
    if (!me || !IN.includes(me.status)) return { ok: false, error: "You're not on a job." };
    this.q("UPDATE mission_members SET status = 'left' WHERE ref = ? AND user_id = ?", m.ref, u.id);
    return { ok: true, left: true, ref: m.ref };
  }

  status(u) {
    this.sweep();
    const t = this.now();
    const m = this.busy(u.id);
    let active = null;
    if (m) {
      const def = missionById(m.mission_id);
      const maxEnd = m.started + (def ? def.limits.maxTime * 1000 : 0);
      active = { ref: m.ref, id: m.mission_id, leader: m.leader_id === u.id, started: m.started, expires: m.expires,
        held: t > maxEnd, crew: this.members(m.ref).map((k) => ({ name: k.name, status: k.status })) };
    }
    const invites = this.q(`SELECT m.ref, m.mission_id, m.started, m.expires, m.split, l.name AS leader FROM mission_members k
      JOIN missions m ON m.ref = k.ref JOIN mission_members l ON l.ref = m.ref AND l.status = 'leader'
      WHERE k.user_id = ? AND k.status = 'invited' AND m.state = 'running'`, u.id).map((r) => {
      const crew = this.members(r.ref).map((k) => k.name);
      const s = computePayoutSplit(100, crew, r.split ? JSON.parse(r.split) : null);
      return { ref: r.ref, id: r.mission_id, leader: r.leader, players: crew.length, sharePct: s.ok ? s.pcts[u.name] : null, expires: r.expires };
    });
    const cooldowns = Object.fromEntries(this.q("SELECT mission_id, until FROM mission_cooldowns WHERE user_id = ? AND until > ?", u.id, t).map((r) => [r.mission_id, r.until]));
    const x = this.q("SELECT xp, jobs FROM mission_xp WHERE user_id = ?", u.id)[0] || { xp: 0, jobs: 0 };
    const repXp = this.repXp(u.id), levels = levelsOf(repXp);
    const rep = Object.fromEntries(CONTACT_IDS.map((id) => [id, repProgress(repXp[id])]));
    // 37.3: a house another crew holds is "taken"; a robbed house waits for its loot (the later of that and my cooldown)
    const row = (d) => {
      if (active && active.id === d.id) return { id: d.id, status: "active" };
      if (levels[d.contact] < minRepOf(d)) return { id: d.id, status: "locked", need: minRepOf(d) };
      if (this.heldBy(d)) return { id: d.id, status: "taken" };
      const until = Math.max(cooldowns[d.id] || 0, this.respawnUntil(d));
      return until ? { id: d.id, status: "cooldown", until } : { id: d.id, status: "ready" };
    };
    // 38.7: a heist finale's row says how far the preps are
    const missions = allMissions().filter((d) => this.open(d)).map((d) => (d.requires ? { ...row(d), prep: this.preps(d, u.id) } : row(d)));
    return { ok: true, now: t, name: u.name, active, invites, cooldowns, xp: x.xp, jobs: x.jobs, rep, missions };
    });
    return { ok: true, now: t, name: u.name, active, invites, cooldowns, xp: x.xp, jobs: x.jobs, rep, missions, daily: this.daily(u.id) };
  }
}
