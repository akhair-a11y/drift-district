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

  37.7 / 37.8 the crew flow (migration 19, MISSIONS_CREW_SCHEMA; constants in src/game/missions/join.js and
  crew-rules.js). A leader who starts with `gather: true` and invited players gets a gather phase: the job is held
  (`gather_until`, 2 minutes) while the crew meets at the start; nothing can finish until the leader launches it.
    /api/mission/launch   { token, mtoken, without?: [names] } the leader sets off; `without` (accepted players not in
                          the start circle) only once the gather timer is over: they become `missed`. The job's clock
                          (`started`, `expires`) starts now. A second launch is refused (replay-safe).
    /api/mission/wait     { token, mtoken }  after the timer: one more minute (at most INVITE_CONSTANTS.maxWaits)
    /api/mission/split    { token, mtoken, split: { name: pct } | null }  while gathering only; the names must be
                          exactly the players still listed (leader, invited, accepted), each >= 15%, sum 100
    /api/mission/invite   { token, mtoken, crew: [names] }  more players (crew, or anyone nearby) until the first
                          objective is done; a changed roster puts the split back to even
    /api/mission/progress { token, mtoken }  the leader's game: the first objective is done (late joining closes)
    /api/mission/ping     { token }  a crew member's game says it's still here (every few seconds while on a job)
  Late join: a player who declined, missed the start, left or was dropped can accept again (/api/mission/accept) while
  the first objective isn't done. Presence (`watch` jobs only, the crew flow): a member whose game hasn't pinged for
  CREW_MISSION_RULES.disconnectHoldMs (2 minutes) is `dropped`: no share, the rest share the pay (finish works the
  split out over the players still in, crew-rules.js computeLiveSplit, so each keeps at least their 15%).

  crew-mg (docs/handoff/crew-mg.md): the lead can change hands once a job is under way, so a crew whose leader left or
  dropped can still finish and be paid (once).
    /api/mission/fail     { token, mtoken, handover: true }  the leader leaves a launched job a member is still in: the
                          leader is out (status left, no share); the job runs on with the lead open
    /api/mission/lead     { token }  a member still in takes the lead when it's open (nobody holds it, or the leader's
                          game hasn't been heard for CREW_MISSION_RULES.leadHandoverMs): a new mission token (shown once,
                          to the new leader; the old token's hash is gone, so it can't finish, launch or invite), the
                          job's ref, clock, roster and split unchanged; a quiet old leader is dropped (no share)
  Every leader call (finish, launch, wait, split, invite, progress) needs the caller to hold the lead (status leader)
  as well as the token. status / ping: active.leadOpen. The leader's own pings keep `seen` fresh. No new table.
*/
import { sha256 } from "./accounts.js";
import { CONTACT_IDS, MISSION_LIMITS, allMissions, crewOnlyOf, missionById } from "../src/game/missions/catalogue.js";
import { callsFor, contactName, levelsOf, minRepOf, repProgress, repXpOf } from "../src/game/missions/contacts.js";
import { prepStatus } from "../src/game/missions/data/heists.js";
import { CREW_MISSION_RULES, computeLiveSplit, presenceOf, computePayoutSplit, scaleForCrew, validateMissionStart } from "../src/game/missions/crew-rules.js";
import { INVITE_CONSTANTS } from "../src/game/missions/join.js";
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
    kind TEXT NOT NULL,               -- too_fast | too_much_loot | bad_result | not_leader | replay | expired | crew_short | pay_failed | lead_left | lead_handover
    detail TEXT                       -- JSON, never a token
  );
  CREATE INDEX IF NOT EXISTS mission_log_at ON mission_log(at);
`;
// migration 19 (37.7 / 37.8): the gather phase, late joining and presence (worker/db.js)
export const MISSIONS_CREW_SCHEMA = `
  ALTER TABLE missions ADD COLUMN gather_until INTEGER;            -- the gather deadline while the crew meets; NULL once under way
  ALTER TABLE missions ADD COLUMN launched INTEGER;                -- when the leader set off
  ALTER TABLE missions ADD COLUMN first_done INTEGER;              -- when the first objective was done (late join closes)
  ALTER TABLE missions ADD COLUMN waits INTEGER NOT NULL DEFAULT 0; -- "wait 1 more minute" used
  ALTER TABLE missions ADD COLUMN watch INTEGER NOT NULL DEFAULT 0; -- 1: the crew flow (presence and late join apply)
  ALTER TABLE mission_members ADD COLUMN seen INTEGER;             -- the member's game last said it's here
`;

const hex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const IN = ["leader", "accepted"];   // statuses that count as "in the mission"
const LISTED = ["leader", "invited", "accepted"];   // 37.7: still on the roster (the split names these)
const LATE = ["declined", "missed", "left", "dropped"];   // 37.7: may join late while the first objective isn't done
const GATHER_MAX = INVITE_CONSTANTS.gatherMs + INVITE_CONSTANTS.maxWaits * INVITE_CONSTANTS.waitExtraMs;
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
      case "/api/mission/launch": return this.launch(u, b);     // 37.7
      case "/api/mission/wait": return this.wait(u, b);         // 37.7
      case "/api/mission/split": return this.setSplit(u, b);    // 37.8
      case "/api/mission/invite": return this.invite(u, b);     // 37.7
      case "/api/mission/progress": return this.progress(u, b); // 37.7
      case "/api/mission/ping": return this.ping(u);            // 37.8
      case "/api/mission/lead": return this.claimLead(u);       // 37.8 crew-mg: take over the lead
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
    // 37.7: the crew flow (gather: true) holds the job while the crew meets at the start (with someone invited)
    const watch = b.gather === true ? 1 : 0, gather = watch && ids.length > 1;
    const t = this.now(), run = Math.round(def.limits.maxTime * 1000) + MISSION_LIMITS.holdMs;
    const expires = t + (gather ? GATHER_MAX : 0) + run, gatherUntil = gather ? t + INVITE_CONSTANTS.gatherMs : null;
    this.q(`INSERT INTO missions (ref, token_hash, mission_id, leader_id, split, started, expires, state, gather_until, launched, watch)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'running', ?, ?, ?)`, ref, th, def.id, u.id, split ? JSON.stringify(split) : null, t, expires, gatherUntil, gather ? null : t, watch);
    ids.forEach((id, i) => this.q("INSERT INTO mission_members (ref, user_id, name, status, seen) VALUES (?, ?, ?, ?, ?)", ref, id, names[i], i ? "invited" : "leader", t));
    return { ok: true, mtoken, ref, id: def.id, started: t, expires, crew: names.map((n, i) => ({ name: n, status: i ? "invited" : "leader" })), now: t,
      ...(gather ? { gatherUntil } : {}) };
  }

  accept(u, b) {
    this.sweep();
    const ref = typeof b.ref === "string" ? b.ref : "";
    const m = this.q("SELECT * FROM missions WHERE ref = ?", ref)[0];
    const me = m && this.q("SELECT status FROM mission_members WHERE ref = ? AND user_id = ?", ref, u.id)[0];
    if (!m || !me) return { ok: false, error: "No such invite." };
    if (m.state !== "running") return { ok: false, error: "That job is over." };
    // 37.7 late join: a player who declined, missed the start, left or was dropped, in the crew flow, before the first objective
    const late = !!m.watch && LATE.includes(me.status);
    if (me.status !== "invited" && !late) return { ok: false, error: me.status === "accepted" ? "You're already in." : "That invite is closed." };
    if (!b.accept) { if (!late) this.q("UPDATE mission_members SET status = 'declined' WHERE ref = ? AND user_id = ?", ref, u.id); return { ok: true, declined: true }; }
    if (late && m.first_done) return { ok: false, error: "Too late to join: the crew is past the first objective.", closed: true };
    if (this.busy(u.id)) return { ok: false, error: "You're already on a job." };
    if (this.cooldown(u.id, m.mission_id)) return { ok: false, error: "You can't do this job again yet." };
    if (late) {
      const def = missionById(m.mission_id), listed = this.members(ref).filter((k) => LISTED.includes(k.status)).length;
      if (def && listed >= Math.min(def.crew.max, CREW_MISSION_RULES.maxCrewSize)) return { ok: false, error: "The crew is full." };
    }
    this.q("UPDATE mission_members SET status = 'accepted', seen = ? WHERE ref = ? AND user_id = ?", this.now(), ref, u.id);
    return { ok: true, ref, id: m.mission_id, started: m.started, expires: m.expires, ...(late ? { late: true } : {}),
      ...(m.gather_until != null ? { gatherUntil: m.gather_until } : {}) };
  }

  async finish(u, b) {
    const mtoken = typeof b.mtoken === "string" ? b.mtoken : "";
    if (!/^[0-9a-f]{64}$/.test(mtoken)) return { ok: false, error: "Mission token required." };
    const th = await sha256(mtoken);
    // no await from here on
    this.sweep();
    const m = this.q("SELECT * FROM missions WHERE token_hash = ?", th)[0];
    if (!m) return { ok: false, error: "Mission token required." };
    if (m.leader_id !== u.id || !this.leads(m.ref, u.id)) { this.log(u.id, m.ref, m.mission_id, "not_leader"); return { ok: false, error: "Only the leader can finish the job." }; }
    if (m.state !== "running") {
      this.log(u.id, m.ref, m.mission_id, m.state === "expired" ? "expired" : "replay", { state: m.state });
      return { ok: false, error: m.state === "expired" ? "The job ran out of time." : "This job is already over.", state: m.state };
    }
    if (m.gather_until != null) return { ok: false, error: "Your crew hasn't set off yet.", gathering: true };   // 37.7
    this.dropStale(m);   // 37.8: a member quiet for over 2 minutes is out (no share)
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
    const joined = this.members(m.ref).filter((k) => k.status === "leader" || k.status === "accepted" || k.status === "left" || k.status === "dropped").length;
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
    // 37.8: the leader's split over the players still in (each keeps >= 15%; an even split when it doesn't name them all)
    const split = computeLiveSplit(total, names, this.splitOf(m));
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
    if (m.leader_id === u.id && this.leads(m.ref, u.id)) {
      // crew-mg: the leader leaves a launched job the crew plays on (handover: true, a member still in): the leader is
      // out (no share) and the job runs on with nobody leading until a member takes the lead (/api/mission/lead)
      const others = this.members(m.ref).filter((k) => k.status === "accepted").length;
      if (b.handover === true && others && m.gather_until == null) {
        this.q("UPDATE mission_members SET status = 'left' WHERE ref = ? AND user_id = ? AND status = 'leader'", m.ref, u.id);
        this.log(u.id, m.ref, m.mission_id, "lead_left", { crew: others });
        return { ok: true, left: true, handover: true, ref: m.ref };
      }
      this.q("UPDATE missions SET state = 'failed', ended = ? WHERE ref = ? AND state = 'running'", this.now(), m.ref);
      return { ok: true, failed: true, ref: m.ref };
    }
    const me = this.q("SELECT status FROM mission_members WHERE ref = ? AND user_id = ?", m.ref, u.id)[0];
    if (!me || !IN.includes(me.status)) return { ok: false, error: "You're not on a job." };
    this.q("UPDATE mission_members SET status = 'left' WHERE ref = ? AND user_id = ?", m.ref, u.id);
    // crew-mg: the last one in leaves a job whose leader already left: nobody is on it any more, it fails (no pay)
    if (!this.members(m.ref).some((k) => IN.includes(k.status))) { this.q("UPDATE missions SET state = 'failed', ended = ? WHERE ref = ? AND state = 'running'", this.now(), m.ref); return { ok: true, left: true, failed: true, ref: m.ref }; }
    return { ok: true, left: true, ref: m.ref };
  }

  // ---------------------------------------------------------------- 37.7 / 37.8 the crew flow
  // crew-mg: does this account still hold the lead (status 'leader'; a leader who left or was dropped doesn't)
  leads(ref, userId) { const r = this.q("SELECT status FROM mission_members WHERE ref = ? AND user_id = ?", ref, userId)[0]; return !!r && r.status === "leader"; }
  // crew-mg: the lead is open when nobody holds it (the leader left the run) or the leader's game hasn't been heard for
  // CREW_MISSION_RULES.leadHandoverMs; never while the crew is still gathering
  leadOpen(m, all = null) {
    if (!m || m.state !== "running" || m.gather_until != null) return false;
    const lead = (all || this.q("SELECT name, status, seen FROM mission_members WHERE ref = ?", m.ref)).find((k) => k.status === "leader");
    return !lead || !Number.isFinite(lead.seen) || this.now() - lead.seen > CREW_MISSION_RULES.leadHandoverMs;
  }
  // crew-mg: a member still in a launched job takes over the lead when it's open. The job keeps its ref, roster, clock
  // and split; the mission token is new (the old leader's token can no longer finish, launch or invite: its hash is
  // gone) and is shown once, to the new leader. A quiet leader who loses the lead is dropped (no share).
  async claimLead(u) {
    const mtoken = hex(32), th = await sha256(mtoken);
    // no await from here on
    this.sweep();
    const m = this.busy(u.id);
    if (!m) return { ok: false, error: "You're not on a job." };
    if (this.leads(m.ref, u.id)) return { ok: false, error: "You already lead this job.", leading: true };
    if (m.gather_until != null) return { ok: false, error: "Your crew hasn't set off yet.", gathering: true };
    const all = this.q("SELECT user_id, name, status, seen FROM mission_members WHERE ref = ? ORDER BY rowid", m.ref);
    const lead = all.find((k) => k.status === "leader");
    if (!this.leadOpen(m, all)) return { ok: false, error: `${lead.name} still leads the job.`, leader: lead.name };
    const got = this.q("UPDATE missions SET token_hash = ?, leader_id = ? WHERE ref = ? AND state = 'running' AND leader_id = ? RETURNING ref", th, u.id, m.ref, m.leader_id);
    if (!got.length) return { ok: false, error: "Someone else took the lead." };
    if (lead) this.q("UPDATE mission_members SET status = 'dropped' WHERE ref = ? AND user_id = ? AND status = 'leader'", m.ref, lead.user_id);
    this.q("UPDATE mission_members SET status = 'leader', seen = ? WHERE ref = ? AND user_id = ?", this.now(), m.ref, u.id);
    this.log(u.id, m.ref, m.mission_id, "lead_handover", { from: lead ? lead.name : null, quiet: !!lead });
    return { ok: true, mtoken, ref: m.ref, id: m.mission_id, started: m.started, expires: m.expires, now: this.now(), firstDone: !!m.first_done,
      crew: this.members(m.ref).map((k) => ({ name: k.name, status: k.status })), ...(lead ? { dropped: lead.name } : {}) };
  }
  splitOf(m) { try { const v = m.split ? JSON.parse(m.split) : null; return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch { return null; } }
  // the leader's own running job, from their mission token (or an error reply)
  async lead(u, b) {
    const mtoken = typeof b.mtoken === "string" ? b.mtoken : "";
    if (!/^[0-9a-f]{64}$/.test(mtoken)) return { err: { ok: false, error: "Mission token required." } };
    const th = await sha256(mtoken);
    this.sweep();
    const m = this.q("SELECT * FROM missions WHERE token_hash = ?", th)[0];
    if (!m) return { err: { ok: false, error: "Mission token required." } };
    if (m.leader_id !== u.id || !this.leads(m.ref, u.id)) { this.log(u.id, m.ref, m.mission_id, "not_leader"); return { err: { ok: false, error: "Only the leader can do that." } }; }
    if (m.state !== "running") return { err: { ok: false, error: "This job is already over.", state: m.state } };
    return { m, def: missionById(m.mission_id) };
  }
  // 37.8: crew-flow members whose game hasn't pinged for the 2-minute hold are out (no share; they may join late)
  dropStale(m) {
    if (!m || !m.watch) return [];
    const cut = this.now() - CREW_MISSION_RULES.disconnectHoldMs;
    return this.q("UPDATE mission_members SET status = 'dropped' WHERE ref = ? AND status = 'accepted' AND seen IS NOT NULL AND seen < ? RETURNING name", m.ref, cut).map((r) => r.name);
  }
  // what a crew member's game shows about the running job: gather timer, crew with presence, the live split
  activeView(m, u) {
    const t = this.now(), def = missionById(m.mission_id);
    const maxEnd = m.started + (def ? def.limits.maxTime * 1000 : 0);
    const all = this.q("SELECT user_id, name, status, seen FROM mission_members WHERE ref = ? ORDER BY rowid", m.ref);
    const listed = all.filter((k) => LISTED.includes(k.status)).map((k) => k.name), live = all.filter((k) => IN.includes(k.status)).map((k) => k.name);
    const sp = computeLiveSplit(100, live, this.splitOf(m)), lp = computeLiveSplit(100, listed, this.splitOf(m));
    return { ref: m.ref, id: m.mission_id, leader: m.leader_id === u.id, leaderName: (all.find((k) => k.status === "leader") || {}).name || "",
      started: m.started, expires: m.expires, held: m.gather_until == null && t > maxEnd,
      crewFlow: !!m.watch, gathering: m.gather_until != null, gatherUntil: m.gather_until, waits: m.waits || 0, maxWaits: INVITE_CONSTANTS.maxWaits,
      firstDone: !!m.first_done, custom: lp.custom, split: lp.pcts, shares: sp.pcts, leadOpen: this.leadOpen(m, all),
      crew: all.map((k) => ({ name: k.name, status: k.status, ...(m.watch && k.status === "accepted" ? { presence: presenceOf(k.seen, t) } : {}) })) };
  }
  // a crew member's game: still here (every PRESENCE.pingMs while on a job). Back after the hold: dropped (join late)
  ping(u) {
    this.sweep();
    const t = this.now(), row = this.touch(u);
    const m = this.busy(u.id);
    if (m) this.dropStale(m);
    const a = this.busy(u.id);
    return { ok: true, now: t, active: a ? this.activeView(a, u) : null, invites: this.invitesOf(u), joinable: this.joinable(u), ...(row && row.dropped ? { dropped: true } : {}) };
  }
  // the member's crew-flow job: note that their game is here (gone past the hold: dropped now). null: none
  touch(u) {
    const t = this.now();
    // crew-mg: the leader's game is here too (the lead hands over when it goes quiet), on any running job
    this.q("UPDATE mission_members SET seen = ? WHERE user_id = ? AND status = 'leader' AND ref IN (SELECT ref FROM missions WHERE state = 'running')", t, u.id);
    const row = this.q(`SELECT m.*, k.seen AS my_seen, k.status AS my_status FROM missions m JOIN mission_members k ON k.ref = m.ref
      WHERE k.user_id = ? AND k.status = 'accepted' AND m.state = 'running' AND m.watch = 1 LIMIT 1`, u.id)[0];
    if (row) {
      if (row.my_seen != null && t - row.my_seen > CREW_MISSION_RULES.disconnectHoldMs) {
        this.q("UPDATE mission_members SET status = 'dropped' WHERE ref = ? AND user_id = ? AND status = 'accepted'", row.ref, u.id);
        this.log(u.id, row.ref, row.mission_id, "dropped", { gone: t - row.my_seen });
        return { dropped: true };
      }
      this.q("UPDATE mission_members SET seen = ? WHERE ref = ? AND user_id = ?", t, row.ref, u.id);
    }
    return row || null;
  }
  // 37.7: crew-flow jobs this player may still join (declined, missed, left or dropped; before the first objective)
  joinable(u) {
    return this.q(`SELECT m.ref, m.mission_id, m.split, l.name AS leader FROM mission_members k JOIN missions m ON m.ref = k.ref
      JOIN mission_members l ON l.ref = m.ref AND l.status = 'leader'
      WHERE k.user_id = ? AND k.status IN ('declined', 'missed', 'left', 'dropped') AND m.state = 'running' AND m.watch = 1 AND m.first_done IS NULL`, u.id)
      .map((r) => {
        const crew = this.members(r.ref).filter((k) => IN.includes(k.status)).map((k) => k.name);
        return { ref: r.ref, id: r.mission_id, leader: r.leader, players: crew.length + 1, sharePct: computeLiveSplit(100, [...crew, u.name], null).pcts[u.name] };
      });
  }
  // 37.7: the leader sets off. Before the timer runs out only with everyone (the leader's game launches once every
  // accepted player is in the start circle); after it, `without` names the accepted players left behind (missed).
  async launch(u, b) {
    const { m, def, err } = await this.lead(u, b);
    if (err) return err;
    if (m.gather_until == null) return { ok: false, error: "The job is already under way.", started: m.started };
    const raw = Array.isArray(b.without) ? b.without : [];
    if (raw.length > 8 || raw.some((n) => typeof n !== "string")) return { ok: false, error: "Bad crew list." };
    const crew = this.members(m.ref);
    const without = [];
    for (const n of raw) {
      const k = crew.find((x) => x.name.toLowerCase() === n.toLowerCase());
      if (!k || k.status !== "accepted") return { ok: false, error: `${n} isn't waiting to join.` };
      if (!without.includes(k)) without.push(k);
    }
    const t = this.now();
    if (without.length && t < m.gather_until) return { ok: false, error: "Wait for the timer before starting without them.", gatherUntil: m.gather_until };
    for (const k of without) this.q("UPDATE mission_members SET status = 'missed' WHERE ref = ? AND user_id = ? AND status = 'accepted'", m.ref, k.user_id);
    const expires = t + Math.round(def.limits.maxTime * 1000) + MISSION_LIMITS.holdMs;
    const got = this.q("UPDATE missions SET gather_until = NULL, launched = ?, started = ?, expires = ? WHERE ref = ? AND state = 'running' AND gather_until IS NOT NULL RETURNING ref", t, t, expires, m.ref);
    if (!got.length) return { ok: false, error: "The job is already under way." };
    return { ok: true, ref: m.ref, started: t, expires, missed: without.map((k) => k.name), crew: this.members(m.ref).map((k) => ({ name: k.name, status: k.status })) };
  }
  // 37.7: the timer ran out and someone isn't there yet: one more minute (at most maxWaits, within the gather cap)
  async wait(u, b) {
    const { m, def, err } = await this.lead(u, b);
    if (err) return err;
    if (m.gather_until == null) return { ok: false, error: "The job is already under way." };
    const t = this.now();
    if (t < m.gather_until) return { ok: false, error: "The timer is still running.", gatherUntil: m.gather_until };
    const next = t + INVITE_CONSTANTS.waitExtraMs;
    if ((m.waits || 0) >= INVITE_CONSTANTS.maxWaits) return { ok: false, error: "No more waiting: start without them or call the job off.", noMore: true };
    // the hold covers the extra minute and the whole job after it
    const expires = Math.max(m.expires, next + Math.round(def.limits.maxTime * 1000) + MISSION_LIMITS.holdMs);
    this.q("UPDATE missions SET gather_until = ?, waits = waits + 1, expires = ? WHERE ref = ? AND state = 'running' AND gather_until IS NOT NULL", next, expires, m.ref);
    return { ok: true, gatherUntil: next, waits: (m.waits || 0) + 1, maxWaits: INVITE_CONSTANTS.maxWaits };
  }
  // 37.8: the leader's split, before the start only: every listed player named, each >= 15%, summing to 100
  async setSplit(u, b) {
    const { m, err } = await this.lead(u, b);
    if (err) return err;
    if (m.gather_until == null) return { ok: false, error: "The split is locked once the job is under way." };
    const listed = this.members(m.ref).filter((k) => LISTED.includes(k.status)).map((k) => k.name);
    if (b.split == null) { this.q("UPDATE missions SET split = NULL WHERE ref = ?", m.ref); return { ok: true, split: computeLiveSplit(100, listed, null).pcts, custom: false }; }
    if (typeof b.split !== "object" || Array.isArray(b.split)) return { ok: false, error: "Bad split." };
    const split = {};
    for (const [key, pct] of Object.entries(b.split)) {
      const name = listed.find((n) => n.toLowerCase() === String(key).toLowerCase());
      if (!name) return { ok: false, error: `${key} isn't in the crew.` };
      split[name] = pct;
    }
    const s = computePayoutSplit(100, listed, split);
    if (!s.ok) { this.log(u.id, m.ref, m.mission_id, "bad_split", { split: b.split }); return { ok: false, error: s.error }; }
    this.q("UPDATE missions SET split = ? WHERE ref = ?", JSON.stringify(split), m.ref);
    return { ok: true, split: s.pcts, custom: true };
  }
  // 37.7: invite more players (chosen crew members, or anyone nearby) until the first objective is done
  async invite(u, b) {
    const { m, def, err } = await this.lead(u, b);
    if (err) return err;
    if (m.first_done) return { ok: false, error: "Too late to add players: the crew is past the first objective." };
    const raw = Array.isArray(b.crew) ? b.crew : [];
    if (!raw.length || raw.length > 8 || raw.some((n) => typeof n !== "string")) return { ok: false, error: "Bad crew list." };
    const cap = Math.min(def.crew.max, CREW_MISSION_RULES.maxCrewSize);
    let changed = false;
    for (const n of raw) {
      const row = this.q("SELECT id, name, banned FROM users WHERE name_key = ?", n.toLowerCase())[0];
      if (!row || row.banned) return { ok: false, error: `No player called ${n}.` };
      if (row.id === u.id) continue;
      const k = this.q("SELECT status FROM mission_members WHERE ref = ? AND user_id = ?", m.ref, row.id)[0];
      if (k && LISTED.includes(k.status)) continue;
      if (this.members(m.ref).filter((x) => LISTED.includes(x.status)).length >= cap) return { ok: false, error: `This job takes at most ${cap} players.` };
      if (this.busy(row.id)) return { ok: false, error: `${row.name} is already on a job.` };
      if (this.cooldown(row.id, m.mission_id)) return { ok: false, error: `${row.name} can't do this job again yet.` };
      if (k) this.q("UPDATE mission_members SET status = 'invited', seen = ? WHERE ref = ? AND user_id = ?", this.now(), m.ref, row.id);
      else this.q("INSERT INTO mission_members (ref, user_id, name, status, seen) VALUES (?, ?, ?, 'invited', ?)", m.ref, row.id, row.name, this.now());
      changed = true;
    }
    const reset = changed && !!m.split;
    if (reset) this.q("UPDATE missions SET split = NULL WHERE ref = ?", m.ref);
    return { ok: true, crew: this.members(m.ref).map((k) => ({ name: k.name, status: k.status })), ...(reset ? { splitReset: true } : {}) };
  }
  // 37.7: the leader's game says the first objective is done (the job's run began): late joining closes. Once.
  async progress(u, b) {
    const { m, err } = await this.lead(u, b);
    if (err) return err;
    if (m.gather_until != null) return { ok: false, error: "Set off first." };
    if (!m.first_done) this.q("UPDATE missions SET first_done = ? WHERE ref = ? AND first_done IS NULL", this.now(), m.ref);
    return { ok: true, firstDone: true };
  }

  // the open invites for this player (the invite card): job, leader, players listed, their share if all come
  invitesOf(u) {
    return this.q(`SELECT m.ref, m.mission_id, m.started, m.expires, m.split, m.gather_until, l.name AS leader FROM mission_members k
      JOIN missions m ON m.ref = k.ref JOIN mission_members l ON l.ref = m.ref AND l.status = 'leader'
      WHERE k.user_id = ? AND k.status = 'invited' AND m.state = 'running'`, u.id).map((r) => {
      // 37.8: the share this player gets if everyone still listed comes (the leader's split, or even)
      const crew = this.members(r.ref).filter((k) => LISTED.includes(k.status)).map((k) => k.name);
      const s = computeLiveSplit(100, crew, this.splitOf(r));
      return { ref: r.ref, id: r.mission_id, leader: r.leader, players: crew.length, sharePct: Number.isFinite(s.pcts[u.name]) ? s.pcts[u.name] : null, expires: r.expires,
        ...(r.gather_until != null ? { gatherUntil: r.gather_until } : {}) };
    });
  }

  status(u) {
    this.sweep();
    const t = this.now();
    this.touch(u);   // 37.8: a status counts as a ping
    const m = this.busy(u.id);
    if (m) this.dropStale(m);   // 37.8
    const active = m && this.busy(u.id) ? this.activeView(m, u) : null;
    const invites = this.invitesOf(u);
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
    return { ok: true, now: t, name: u.name, active, invites, joinable: this.joinable(u), cooldowns, xp: x.xp, jobs: x.jobs, rep, missions, daily: this.daily(u.id) };
  }
}
