/*
  Online plan 40.2 (PLAN.md "Keeping a shared world fair"): passive mode and the griefing rules, on the server.
  The server decides; the browser only asks.

  Passive mode (signed-in accounts only; guests have no passive mode):
    /api/passive { token, on? } -> { ok, on, wait, raid, raidWait } | { ok: false, error, wait?, raidWait?, status }
      no on: just the status. on: true | false switches it, at most once every 2 minutes (PASSIVE.cooldownMs, either
      way; asking for what you already have costs nothing and answers again: true). Switching on is refused during a
      raid and for 5 minutes after one (PASSIVE.raidMs); switching off never waits for a raid.
      wait / raidWait: ms until you may switch / switch on again (0 = now).
    While on: world.js refuses /api/mission/start and /api/mission/accept (accepting; declining still works), and a
    death this account reports with a killer named drops no cash bag (nobody can hurt a passive player); neither does
    a death whose named killer is a passive account. The no-damage rule itself is the browsers' (as every fight in
    the game is): src/game/passive.js, 18-combat-core.js, 23-online.js.
  Raid hook (39.3 calls it; raids aren't built yet): raid(uid, "start") marks the account as in a raid and switches
    passive off at once (no cooldown); raid(uid, "end") ends it, and passive can't come back on for 5 minutes.
  Repeat kills (losses.js asks killed() for every death reported with a killer): the same killer killing the same
    player again within 5 minutes of their last kill of them (PASSIVE.repeatMs) drops nothing. Every kill counts,
    so killing someone every 4 minutes drops one bag, then nothing. The killer is the name the dead player's game
    reports (an account's or a guest's), compared case-blind.

  Tables (migration 16 in db.js, PASSIVE_SCHEMA): passive_mode (user_id, on_now, changed, raid, raid_at),
    pvp_kills (victim, killer, at) (kept an hour).
*/

export const PASSIVE = { cooldownMs: 2 * 60000, raidMs: 5 * 60000, repeatMs: 5 * 60000, keepKillsMs: 3600e3 };

export const PASSIVE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS passive_mode (
    user_id INTEGER PRIMARY KEY,
    on_now INTEGER NOT NULL DEFAULT 0,   -- 1 while passive
    changed INTEGER NOT NULL DEFAULT 0,  -- ms, the last switch the player made (the cooldown runs from it)
    raid INTEGER NOT NULL DEFAULT 0,     -- 1 while in a raid (39.3)
    raid_at INTEGER NOT NULL DEFAULT 0   -- ms, when the last raid started or ended
  );
  CREATE TABLE IF NOT EXISTS pvp_kills (
    victim INTEGER NOT NULL,
    killer TEXT NOT NULL,                -- the killer's name, lower case
    at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS pvp_kills_pair ON pvp_kills(victim, killer, at);
`;

const mmss = (ms) => { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

export class Passive {
  constructor(sql, now = Date.now) { this.sql = sql; this.now = now; }
  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }
  row(uid) {
    const r = this.q("SELECT on_now, changed, raid, raid_at FROM passive_mode WHERE user_id = ?", uid)[0];
    return r ? { on: !!r.on_now, changed: Number(r.changed), raid: !!r.raid, raidAt: Number(r.raid_at) } : { on: false, changed: 0, raid: false, raidAt: 0 };
  }
  isOn(uid) { return !!uid && this.row(uid).on; }
  status(uid) {
    const r = this.row(uid), t = this.now();
    const wait = r.changed ? Math.max(0, r.changed + PASSIVE.cooldownMs - t) : 0;
    const raidWait = r.raid ? PASSIVE.raidMs : r.raidAt ? Math.max(0, r.raidAt + PASSIVE.raidMs - t) : 0;
    return { ok: true, on: r.on, wait, raid: r.raid, raidWait };
  }
  set(uid, on) {
    const s = this.status(uid);
    if (on === s.on) return { ...s, again: true };
    if (s.wait > 0) return { ...s, ok: false, error: `You can switch passive mode again in ${mmss(s.wait)}.`, status: 429 };
    if (on && (s.raid || s.raidWait > 0))
      return { ...s, ok: false, error: s.raid ? "Not during a raid." : `Not within 5 minutes of a raid (${mmss(s.raidWait)} left).`, status: 409 };
    const t = this.now();
    this.q(`INSERT INTO passive_mode (user_id, on_now, changed) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET on_now = excluded.on_now, changed = excluded.changed`, uid, on ? 1 : 0, t);
    return this.status(uid);
  }
  // 39.3's hook: "start" when a raid involves this account (raider or owner), "end" when it's over
  raid(uid, phase) {
    const t = this.now();
    if (phase === "start")
      this.q(`INSERT INTO passive_mode (user_id, on_now, raid, raid_at) VALUES (?, 0, 1, ?)
        ON CONFLICT(user_id) DO UPDATE SET on_now = 0, raid = 1, raid_at = excluded.raid_at`, uid, t);
    else if (phase === "end")
      this.q(`INSERT INTO passive_mode (user_id, raid, raid_at) VALUES (?, 0, ?)
        ON CONFLICT(user_id) DO UPDATE SET raid = 0, raid_at = excluded.raid_at`, uid, t);
    return this.status(uid);
  }
  // a death reported with a killer: records the kill; true when it may drop a bag (not a repeat kill within 5
  // minutes, nobody passive). killerName is the name the dead player's game reported.
  killed(victim, killerName) {
    const key = String(killerName || "").trim().toLowerCase().slice(0, 24), t = this.now();
    if (!key) return false;
    const repeat = this.q("SELECT 1 AS y FROM pvp_kills WHERE victim = ? AND killer = ? AND at > ? LIMIT 1", victim, key, t - PASSIVE.repeatMs).length > 0;
    this.q("DELETE FROM pvp_kills WHERE at < ?", t - PASSIVE.keepKillsMs);
    this.q("INSERT INTO pvp_kills (victim, killer, at) VALUES (?, ?, ?)", victim, key, t);
    if (repeat) return false;
    if (this.isOn(victim)) return false;
    const k = this.q("SELECT id FROM users WHERE name_key = ?", key)[0];
    return !(k && this.isOn(Number(k.id)));
  }
  handle(b, u) {
    if (b.on === true || b.on === false) return this.set(u.id, b.on);
    return this.status(u.id);
  }
}
