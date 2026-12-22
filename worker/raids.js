/*
  Online plan stage 39 (docs/online/stage-39.md): raids on guarded houses, decided on the server.
  39.3 start, breach kit (2% of the price from the fixer), owner alert and one-time Defend, passive and property locks,
  the 2-minute empty reset; 39.4 the 60 s deed-terminal capture and the takeover (80/20 buy-out, 10/90 vault, locker,
  garage); 39.5 cooldowns and protections (2 h killed-raider ban, 1 h failed-raid lock, 24 h new-owner shield).

  Mounted in the World (worker/world.js): RAIDS_SCHEMA is migration 17 (worker/db.js), routes /api/raid/* go through
  Raids.handle(path, body, user). The API contract is at the top of docs/handoff/raids.md.

  The server decides ownership, money, kits, who is online, timers and locks; the browser only asks and reports
  where its own player is (on the property, in the office). No amount, price, time or duration the browser sends is
  ever used: the capture clock is the World's clock between the raider's own pings, and a gap never counts.
  Every money change goes through worker/money.js (wallets().change: one ledger row per (user, reason, source), so a
  replayed request can't pay twice). The Durable Object runs each request as one step (no await from a check to its
  write), so two requests can't race between a check and the change it guards.
*/
import { MAX_GUARDED, PROPERTY, isGuarded } from "../src/game/property-data.js";
import {
  RAID_RULES,
  breachKitCost,
  canStartRaid,
  computeBuyoutSplit,
  computeVaultSplit,
  planLockerTransfer,
} from "../src/game/raids.js";
import { GUNS } from "./prices.js";

// how fresh a report must be: the raider's capture pings (about 1 a second) count only while they come at most this
// far apart; the owner's "I'm in the office" report contests the capture for this long after it was sent
export const RAID_NET = Object.freeze({ captureGapMs: 5000, contestMs: 5000 });

// raid follow-ups: a stranger on a Level 3 Fortress property (no raid) trips the alarm and the owner hears of it on
// /api/raid/alerts (`trespass`). Rate limits: one alarm a minute per house, the same stranger once per 5 minutes per
// house; an alarm stays in the owner's alerts for 2 minutes. Kept in raid_cooldowns (scopes `trespass`, user = the
// stranger, until = alarm + repeatMs; `trespass_house`, user 0, until = alarm + houseGapMs): no new table.
export const TRESPASS = Object.freeze({ houseGapMs: 60000, repeatMs: 300000, showMs: 120000 });
const COOL_SCOPES = "('new_owner_shield', 'failed_raid', 'raider_killed')";

export const RAIDS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS raid_kits (
    user_id INTEGER NOT NULL,
    property_id TEXT NOT NULL,
    cost INTEGER NOT NULL,
    bought_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, property_id)
  );
  CREATE TABLE IF NOT EXISTS active_raids (
    property_id TEXT PRIMARY KEY,       -- one row per house: its last raid (status says whether it's still on)
    owner_id INTEGER NOT NULL,
    raider_id INTEGER NOT NULL,
    price INTEGER NOT NULL,
    kit_cost INTEGER NOT NULL,
    started_at INTEGER NOT NULL,
    defend_used INTEGER NOT NULL DEFAULT 0,
    capture_ms INTEGER NOT NULL DEFAULT 0,  -- deed terminal held so far (World clock)
    empty_since INTEGER,                    -- ms: the raider said they left the property
    status TEXT NOT NULL DEFAULT 'active',  -- active | reset | failed | raider_killed | captured | ended
    level INTEGER NOT NULL DEFAULT 1,       -- the house's security level when the raid started (39.1)
    inside_at INTEGER,                      -- ms: the raider's last report from the property
    capture_at INTEGER,                     -- ms: the raider's last capture ping from the office
    owner_room_at INTEGER,                  -- ms: the owner's last "I'm in the office" report
    ended_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS active_raids_owner ON active_raids(owner_id, status);
  CREATE INDEX IF NOT EXISTS active_raids_raider ON active_raids(raider_id, status);
  CREATE TABLE IF NOT EXISTS raid_pending_cash (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    property_id TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount >= 0),
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS raid_cooldowns (
    scope TEXT NOT NULL,              -- 'raider_killed' | 'failed_raid' | 'new_owner_shield'
    property_id TEXT NOT NULL,
    user_id INTEGER NOT NULL DEFAULT 0, -- 0 for property-wide locks, raider id for killed ban
    until INTEGER NOT NULL,
    PRIMARY KEY (scope, property_id, user_id)
  );
`;

const COLS = `property_id, owner_id, raider_id, price, kit_cost, started_at, defend_used, capture_ms, empty_since, status,
  level, inside_at, capture_at, owner_room_at, ended_at`;
const ENDED = new Set(["reset", "failed", "raider_killed", "captured", "ended"]);

export class Raids {
  /**
   * @param {object} sql - Durable Object SQL storage (`sql.exec(q, ...args)`).
   * @param {() => number} now - Server clock (ms).
   * @param {{ prop: object, wallet: object, passive?: object, isOnline?: (uid: number) => boolean,
   *           cheating?: (uid: number) => boolean }} deps
   */
  constructor(sql, now = () => Date.now(), { prop, wallet, passive = null, isOnline = () => false, cheating = () => false } = {}) {
    this.sql = sql;
    this.now = now;
    this.prop = prop;
    this.wallet = wallet;
    this.passive = passive;
    this.isOnline = isOnline;
    this.cheating = cheating;
    // raid follow-ups: /api/homes (Property.list) asks this for each viewer's friend flags and shield / lock / ban times
    if (prop && typeof prop === "object") prop.raidBoard = (uid) => this.boardInfo(uid);
  }

  q(query, ...args) {
    return this.sql.exec(query, ...args).toArray();
  }

  ownerOf(propertyId) {
    if (this.prop && typeof this.prop.ownerOf === "function") {
      const o = this.prop.ownerOf(propertyId);
      return o ? Number(o.user_id) : null;
    }
    const r = this.q(
      "SELECT user_id FROM owned_properties WHERE prop_id = ? AND guarded = 1",
      propertyId
    )[0];
    return r ? Number(r.user_id) : null;
  }

  nameOf(uid) {
    const r = uid ? this.q("SELECT name FROM users WHERE id = ?", uid)[0] : null;
    return r ? r.name : null;
  }

  guardedHeld(uid) {
    return Number(this.q("SELECT COUNT(*) AS n FROM owned_properties WHERE user_id = ? AND guarded = 1", uid)[0].n);
  }

  // the raw row of the raid on this house that is still on (no timers checked)
  activeRow(propertyId) {
    return this.q(`SELECT ${COLS} FROM active_raids WHERE property_id = ? AND status = 'active'`, propertyId)[0] || null;
  }

  // the raid on this house, after the 2-minute empty rule is applied from the World's clock: when the raider has said
  // they left, or hasn't reported from the property, for 2 minutes, the raid resets (a failed raid: 1 h lock)
  live(propertyId) {
    const row = this.activeRow(propertyId);
    if (!row) return null;
    const from = row.empty_since != null ? Number(row.empty_since) : Number(row.inside_at ?? row.started_at);
    if (this.now() - from >= RAID_RULES.emptyResetMs) {
      this.failRaid(propertyId, { raiderKilled: false, status: "reset" });
      return null;
    }
    return row;
  }

  hasKit(uid, propertyId) {
    return !!this.q("SELECT 1 FROM raid_kits WHERE user_id = ? AND property_id = ?", uid, propertyId)[0];
  }

  isRaided(propertyId) {
    return !!this.live(propertyId);
  }

  setCooldown(scope, propertyId, userId, until) {
    this.q(
      `INSERT INTO raid_cooldowns (scope, property_id, user_id, until)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(scope, property_id, user_id) DO UPDATE SET until = excluded.until`,
      scope,
      propertyId,
      userId,
      until
    );
  }

  cooldownsFor(uid, propertyId) {
    const rows = this.q(
      `SELECT scope, user_id, until FROM raid_cooldowns
       WHERE property_id = ? AND (user_id = 0 OR user_id = ?)`,
      propertyId,
      uid
    );
    let raiderBannedUntil = 0;
    let failedLockUntil = 0;
    let newOwnerShieldUntil = 0;
    for (const r of rows) {
      const u = Number(r.until) || 0;
      if (r.scope === "raider_killed" && Number(r.user_id) === uid) raiderBannedUntil = Math.max(raiderBannedUntil, u);
      if (r.scope === "failed_raid" && Number(r.user_id) === 0) failedLockUntil = Math.max(failedLockUntil, u);
      if (r.scope === "new_owner_shield" && Number(r.user_id) === 0) newOwnerShieldUntil = Math.max(newOwnerShieldUntil, u);
    }
    return { raiderBannedUntil, failedLockUntil, newOwnerShieldUntil };
  }

  // on the owner's allowed list (worker/vehicles.js car_friends: friends who may drive the owner's cars and are welcome at
  // their homes). The guards stand down for them; it never stops a raid (an owner can't make rivals unable to raid by
  // adding them).
  isFriend(ownerId, uid) {
    if (!ownerId || !uid || ownerId === uid) return false;
    try { return !!this.q("SELECT 1 FROM car_friends WHERE owner = ? AND friend = ?", ownerId, uid)[0]; } catch { return false; }
  }

  // what /api/homes adds for this viewer (one read of the cooldowns and one of the friend list for the whole list):
  // { now, friendOf: Set(owner ids whose list has me), cool(id) -> { shieldUntil, lockUntil, bannedUntil } (0 = none) }.
  // lockUntil is the later of the house's failed-raid lock and my own killed-raider ban: either way I can't raid it.
  boardInfo(uid) {
    const t = this.now(), byId = new Map();
    for (const r of this.q(`SELECT scope, property_id, user_id, until FROM raid_cooldowns
        WHERE until > ? AND scope IN ${COOL_SCOPES} AND (user_id = 0 OR user_id = ?)`, t, uid || -1)) {
      const c = byId.get(r.property_id) || { shield: 0, lock: 0, ban: 0 }, u = Number(r.until) || 0;
      if (r.scope === "new_owner_shield" && Number(r.user_id) === 0) c.shield = Math.max(c.shield, u);
      else if (r.scope === "failed_raid" && Number(r.user_id) === 0) c.lock = Math.max(c.lock, u);
      else if (r.scope === "raider_killed" && uid && Number(r.user_id) === uid) c.ban = Math.max(c.ban, u);
      byId.set(r.property_id, c);
    }
    let friendOf = new Set();
    if (uid) try { friendOf = new Set(this.q("SELECT owner FROM car_friends WHERE friend = ?", uid).map((r) => Number(r.owner))); } catch { /* no garages yet */ }
    return {
      now: t, friendOf,
      cool: (id) => { const c = byId.get(id); return c ? { shieldUntil: c.shield, lockUntil: Math.max(c.lock, c.ban), bannedUntil: c.ban } : { shieldUntil: 0, lockUntil: 0, bannedUntil: 0 }; },
    };
  }

  /**
   * A stranger reports they're on a guarded house's property (/api/raid/activity { id, trespass: true }, sent by their
   * game when a Level 3 camera spots them). When the house is a Fortress (Level 3, upkeep paid), has an owner, isn't
   * under raid, and the reporter isn't the owner or on the owner's allowed list, it records an alarm for the owner,
   * within TRESPASS's rate limits. Where the player is is the browser's word (as for every fight); the limits keep a
   * false report from flooding the owner. Answers { ok, alarm: true|false, limited?, why? }.
   */
  trespass(uid, propertyId) {
    const prop = PROPERTY[propertyId];
    if (!prop || !isGuarded(prop)) return { ok: false, error: "Only guarded houses have alarms.", status: 400 };
    const ownerId = this.ownerOf(propertyId);
    if (!ownerId) return { ok: true, alarm: false, why: "unowned" };
    if (ownerId === uid) return { ok: true, alarm: false, why: "owner" };
    if (this.isFriend(ownerId, uid)) return { ok: true, alarm: false, why: "friend" };
    if (this.isRaided(propertyId)) return { ok: true, alarm: false, why: "raid" };
    if (this.levelOf(propertyId) < 3) return { ok: true, alarm: false, why: "level" };
    const t = this.now();
    this.q("DELETE FROM raid_cooldowns WHERE scope IN ('trespass', 'trespass_house') AND until <= ?", t);
    if (this.q("SELECT 1 FROM raid_cooldowns WHERE scope = 'trespass' AND property_id = ? AND user_id = ?", propertyId, uid)[0])
      return { ok: true, alarm: false, limited: true, why: "repeat" };
    if (this.q("SELECT 1 FROM raid_cooldowns WHERE scope = 'trespass_house' AND property_id = ? AND user_id = 0", propertyId)[0])
      return { ok: true, alarm: false, limited: true, why: "house" };
    this.setCooldown("trespass", propertyId, uid, t + TRESPASS.repeatMs);
    this.setCooldown("trespass_house", propertyId, 0, t + TRESPASS.houseGapMs);
    return { ok: true, alarm: true, at: t };
  }

  // the owner's trespass alarms from the last TRESPASS.showMs, on homes they still own (and only from after they bought it)
  trespassFor(ownerId) {
    const t = this.now();
    return this.q(`SELECT c.property_id, c.user_id, c.until FROM raid_cooldowns c
        JOIN owned_properties o ON o.prop_id = c.property_id AND o.user_id = ? AND o.guarded = 1
        WHERE c.scope = 'trespass' AND c.until >= ? AND c.until - ? >= o.bought ORDER BY c.until`,
      ownerId, t + TRESPASS.repeatMs - TRESPASS.showMs, TRESPASS.repeatMs)
      .map((r) => ({ propertyId: r.property_id, at: Number(r.until) - TRESPASS.repeatMs, who: this.nameOf(Number(r.user_id)) }));
  }

  /**
   * Grants 24-hour raid protection to a new owner (called on capture, and on purchase through Property.onGuardedBuy).
   */
  protectNewOwner(propertyId, nowMs = this.now()) {
    const until = nowMs + RAID_RULES.newOwnerShieldMs;
    this.setCooldown("new_owner_shield", propertyId, 0, until);
    return until;
  }

  /**
   * Marks an active raid failed: sets a 1-hour lock on the house, and if the raider
   * was killed, bans that raider from hitting this house for 2 hours.
   */
  failRaid(propertyId, { raiderKilled = false, status = null } = {}) {
    const row = this.activeRow(propertyId);
    if (!row) return { ok: false, error: "No active raid." };
    const t = this.now();
    const failedLockUntil = t + RAID_RULES.failedRaidCooldownMs;
    this.setCooldown("failed_raid", propertyId, 0, failedLockUntil);
    let raiderBannedUntil = 0;
    if (raiderKilled) {
      raiderBannedUntil = t + RAID_RULES.raiderKilledCooldownMs;
      this.setCooldown("raider_killed", propertyId, Number(row.raider_id), raiderBannedUntil);
    }
    const st = status || (raiderKilled ? "raider_killed" : "failed");
    this.endRaid(propertyId, st);
    return {
      ok: true,
      propertyId,
      outcome: st,
      raiderId: Number(row.raider_id),
      raiderKilled: Boolean(raiderKilled),
      failedLockUntil,
      raiderBannedUntil,
    };
  }

  // why this player can't buy a breach kit for this house now (null: they can). Spends and writes nothing
  // (apart from the 2-minute empty rule, which may end a stale raid).
  kitBlock(uid, propertyId) {
    const prop = PROPERTY[propertyId];
    if (!prop || !isGuarded(prop)) return { error: "Only guarded properties need a breach kit.", status: 400 };
    const ownerId = this.ownerOf(propertyId);
    if (!ownerId) return { error: "Nobody owns this property.", status: 404 };
    if (ownerId === uid) return { error: "You can't buy a breach kit for your own house.", status: 400 };
    if (this.cheating(uid)) return { error: "Cheats on: you can't buy anything.", status: 403, cheats: true };
    if (!this.isOnline(ownerId)) return { error: "The owner must be online.", status: 409 };
    if (this.isRaided(propertyId)) return { error: "This property is already under raid.", status: 409 };
    const t = this.now();
    const cd = this.cooldownsFor(uid, propertyId);
    if (cd.newOwnerShieldUntil > t) return { error: "This new owner is protected for 24 hours.", status: 409, until: cd.newOwnerShieldUntil };
    if (cd.failedLockUntil > t) return { error: "This house is locked down after a failed raid.", status: 409, until: cd.failedLockUntil };
    if (cd.raiderBannedUntil > t) return { error: "You were killed here recently — wait 2 hours before raiding again.", status: 409, until: cd.raiderBannedUntil };
    if (this.hasKit(uid, propertyId)) return { error: "You already have a breach kit for this house.", status: 409, hasKit: true };
    return null;
  }

  /**
   * Buys a breach kit from the fixer for a guarded property (2% of list price, reason `breach_kit`).
   * Refuses non-guarded properties, unowned/own properties, offline owners, active cooldowns, and duplicate kits
   * (so a replayed request never pays twice: the second one finds the kit).
   */
  buyBreachKit(uid, propertyId) {
    const block = this.kitBlock(uid, propertyId);
    if (block) return { ok: false, ...block };
    const prop = PROPERTY[propertyId];
    const cost = breachKitCost(prop);
    const t = this.now();
    let wallet;
    try {
      wallet = this.wallet.change(uid, cost, "breach_kit", "raid_kit:" + propertyId + ":" + t);
    } catch {
      return { ok: false, error: `Not enough money for a breach kit ($${cost.toLocaleString()}).`, status: 402 };
    }

    this.q(
      "INSERT INTO raid_kits (user_id, property_id, cost, bought_at) VALUES (?, ?, ?, ?)",
      uid,
      propertyId,
      cost,
      t
    );
    return { ok: true, propertyId, cost, boughtAt: t, ...(wallet || {}) };
  }

  // the security level the house has now (39.1: upkeep worked out first); 1 when Property has no security
  levelOf(propertyId) {
    if (this.prop && typeof this.prop.securityLevel === "function") return this.prop.securityLevel(propertyId);
    return 1;
  }

  // why this player can't start a raid on this house now (null: they can); `active` is the live raid row, if any
  startBlock(uid, propertyId, active = this.live(propertyId)) {
    const prop = PROPERTY[propertyId];
    if (prop && this.cheating(uid)) return { error: "Cheats on: you can't raid.", status: 403, cheats: true };
    const ownerId = prop ? this.ownerOf(propertyId) : null;
    if (prop && ownerId && ownerId !== uid && isGuarded(prop) && this.guardedHeld(uid) >= MAX_GUARDED)
      return { error: `You can hold at most ${MAX_GUARDED} guarded homes.`, status: 409 };
    const w = this.wallet.balance(uid);
    const check = canStartRaid({
      property: prop,
      ownerId,
      ownerOnline: ownerId != null && Boolean(this.isOnline(ownerId)),
      raiderId: uid,
      raiderCash: w?.cash ?? 0,
      raiderBank: w?.bank ?? 0,
      hasBreachKit: this.hasKit(uid, propertyId),
      activeRaid: !!active,
      cooldowns: this.cooldownsFor(uid, propertyId),
      nowMs: this.now(),
    });
    return check.ok ? null : { error: check.error, status: 409 };
  }

  /**
   * Starts a raid if the owner is online, no cooldown/protection blocks it, the raider
   * holds the full list price in cash + bank, and the raider owns a breach kit (consumed on start).
   * A retry by the same raider while their raid is on answers it again (again: true).
   */
  startRaid(uid, propertyId) {
    const prop = PROPERTY[propertyId];
    const active = this.live(propertyId);
    if (active && Number(active.raider_id) === uid) return { ok: true, again: true, raid: this.view(active, uid) };
    const block = this.startBlock(uid, propertyId, active);
    if (block) return { ok: false, ...block };
    const ownerId = this.ownerOf(propertyId);
    const t = this.now();

    const kit = this.q("SELECT cost FROM raid_kits WHERE user_id = ? AND property_id = ?", uid, propertyId)[0];
    this.q("DELETE FROM raid_kits WHERE user_id = ? AND property_id = ?", uid, propertyId);
    const kitCost = kit ? Number(kit.cost) : breachKitCost(prop);
    const level = this.levelOf(propertyId);

    this.q(
      `INSERT INTO active_raids (property_id, owner_id, raider_id, price, kit_cost, started_at, defend_used, capture_ms,
         empty_since, status, level, inside_at, capture_at, owner_room_at, ended_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, NULL, 'active', ?, ?, NULL, NULL, NULL)
       ON CONFLICT(property_id) DO UPDATE SET
         owner_id = excluded.owner_id,
         raider_id = excluded.raider_id,
         price = excluded.price,
         kit_cost = excluded.kit_cost,
         started_at = excluded.started_at,
         defend_used = 0,
         capture_ms = 0,
         empty_since = NULL,
         status = 'active',
         level = excluded.level,
         inside_at = excluded.inside_at,
         capture_at = NULL,
         owner_room_at = NULL,
         ended_at = NULL`,
      propertyId,
      ownerId,
      uid,
      prop.price,
      kitCost,
      t,
      level,
      t
    );

    if (this.passive) {
      this.passive.raid(uid, "start");
      this.passive.raid(ownerId, "start");
    }

    return {
      ok: true,
      raid: {
        propertyId,
        ownerId,
        raiderId: uid,
        owner: this.nameOf(ownerId),
        price: prop.price,
        kitCost,
        startedAt: t,
        level,
        defendAvailable: true,
      },
    };
  }

  /**
   * Returns active raid alerts for a defending owner.
   */
  alertsForOwner(ownerId) {
    const ids = this.q("SELECT property_id FROM active_raids WHERE owner_id = ? AND status = 'active'", ownerId).map((r) => r.property_id);
    return ids.map((id) => this.live(id)).filter(Boolean).map((r) => ({
      propertyId: r.property_id,
      raiderId: Number(r.raider_id),
      raider: this.nameOf(Number(r.raider_id)),
      price: Number(r.price),
      startedAt: Number(r.started_at),
      level: Number(r.level) || 1,
      defendAvailable: !r.defend_used,
      captureMs: Number(r.capture_ms) || 0,
    }));
  }

  /**
   * Consumes the owner's one-time Defend button during an active raid.
   */
  useDefend(uid, propertyId) {
    const row = this.live(propertyId);
    if (!row) return { ok: false, error: "No active raid on this property.", status: 404 };
    if (Number(row.owner_id) !== uid) return { ok: false, error: "Only the owner can use Defend.", status: 403 };
    if (row.defend_used) return { ok: false, error: "Defend button already used.", status: 409, used: true };
    this.q("UPDATE active_raids SET defend_used = 1 WHERE property_id = ?", propertyId);
    return { ok: true, propertyId, defendAvailable: false };
  }

  /**
   * Tracks empty property duration and resets/ends the raid after 2 minutes with nobody inside.
   */
  noteActivity(propertyId, playersInside) {
    const row = this.activeRow(propertyId);
    if (!row) return { ok: false, error: "No active raid.", didReset: false };
    const t = this.now();
    if (playersInside > 0) {
      this.q("UPDATE active_raids SET empty_since = NULL, inside_at = ? WHERE property_id = ?", t, propertyId);
      return { ok: true, didReset: false, emptySince: null };
    }
    const emptySince = row.empty_since != null ? Number(row.empty_since) : t;
    if (row.empty_since == null) {
      this.q("UPDATE active_raids SET empty_since = ? WHERE property_id = ?", emptySince, propertyId);
    }
    if (t - emptySince >= RAID_RULES.emptyResetMs) {
      const f = this.failRaid(propertyId, { raiderKilled: false, status: "reset" });
      return { ok: true, didReset: true, outcome: "reset", failedLockUntil: f.failedLockUntil };
    }
    return { ok: true, didReset: false, emptySince, remainingMs: RAID_RULES.emptyResetMs - (t - emptySince) };
  }

  /**
   * Ends an active raid and releases passive-mode raid lock (starts 5-min post-raid timer).
   */
  endRaid(propertyId, status = "ended") {
    const row = this.activeRow(propertyId);
    if (!row) return { ok: false, error: "No active raid." };
    this.q("UPDATE active_raids SET status = ?, empty_since = NULL, ended_at = ? WHERE property_id = ?", status, this.now(), propertyId);
    if (this.passive) {
      this.passive.raid(Number(row.raider_id), "end");
      this.passive.raid(Number(row.owner_id), "end");
    }
    return { ok: true, propertyId, outcome: status };
  }

  /**
   * Ledger-audited credit through the wallets (worker/money.js): `bank` for reasons paid into Bank (raid_buyout,
   * raid_locker_sale), `cash` for reasons paid into Cash (raid_vault, raid_vault_owner). The source makes it once-only.
   */
  creditWallet(uid, { cash = 0, bank = 0, reason, source }) {
    const amt = Math.max(0, Math.round(Number(cash) || 0)) + Math.max(0, Math.round(Number(bank) || 0));
    if (amt <= 0) return this.wallet.balance(uid);
    return this.wallet.change(uid, amt, reason, source);
  }

  /**
   * Advances the 60-second deed terminal capture timer by `dtMs` (an amount the server worked out: captureTick).
   * Only progresses while the raider holds the office with NO defender in the room.
   */
  recordCapture(propertyId, { raiderInRoom = false, defenderInRoom = false, dtMs = 0, rng = Math.random } = {}) {
    const row = this.activeRow(propertyId);
    if (!row) return { ok: false, error: "No active raid.", captured: false };
    const safeDt = Number.isFinite(dtMs) && dtMs > 0 ? Math.round(dtMs) : 0;
    const contested = Boolean(raiderInRoom && defenderInRoom);
    const nextMs =
      raiderInRoom && !defenderInRoom
        ? Math.min(RAID_RULES.captureHoldMs, Number(row.capture_ms || 0) + safeDt)
        : Number(row.capture_ms || 0);
    this.q("UPDATE active_raids SET capture_ms = ? WHERE property_id = ?", nextMs, propertyId);
    if (nextMs >= RAID_RULES.captureHoldMs) {
      return this.completeTakeover(propertyId, { rng });
    }
    return {
      ok: true,
      captured: false,
      contested,
      captureMs: nextMs,
      progressPct: Math.min(100, Math.round((nextMs / RAID_RULES.captureHoldMs) * 100)),
    };
  }

  /**
   * The raider's capture ping (/api/raid/capture, about once a second while in the office). The time held is the
   * World's clock since the raider's previous ping from the office, and only when that came at most
   * RAID_NET.captureGapMs before (a gap, or leaving the room, pauses the hold; progress is kept). The owner's own
   * "in the office" report in the last RAID_NET.contestMs contests it (no progress).
   */
  captureTick(uid, propertyId, inRoom, { rng = Math.random } = {}) {
    const last = this.q("SELECT raider_id, status FROM active_raids WHERE property_id = ?", propertyId)[0];
    const row = this.live(propertyId);
    if (!row) {
      if (last && last.status === "captured" && Number(last.raider_id) === uid && this.ownerOf(propertyId) === uid)
        return { ok: true, captured: true, already: true, propertyId };   // a retry after the takeover
      return { ok: false, error: "No active raid.", status: 404, captured: false, over: true };
    }
    if (Number(row.raider_id) !== uid) return { ok: false, error: "Only the raider can take the deed terminal.", status: 403 };
    const t = this.now();
    const prev = row.capture_at != null ? Number(row.capture_at) : null;
    const dt = inRoom && prev != null && t - prev >= 0 && t - prev <= RAID_NET.captureGapMs ? t - prev : 0;
    const contested = !!inRoom && row.owner_room_at != null && t - Number(row.owner_room_at) <= RAID_NET.contestMs;
    this.q("UPDATE active_raids SET capture_at = ?, inside_at = ?, empty_since = NULL WHERE property_id = ?", inRoom ? t : null, t, propertyId);
    const res = this.recordCapture(propertyId, { raiderInRoom: !!inRoom, defenderInRoom: contested, dtMs: dt, rng });
    if (!res.ok) return { ...res, status: 409 };
    return res.captured ? res : { ...res, contested, captureHoldMs: RAID_RULES.captureHoldMs };
  }

  /**
   * Where a player in the raid is (/api/raid/activity): the raider says whether they're on the property (the 2-minute
   * empty rule), the owner whether they're in the office (contests the capture).
   */
  activity(uid, propertyId, { inside = false, inRoom = false } = {}) {
    const raw = this.activeRow(propertyId);
    const t = this.now();
    if (raw && Number(raw.raider_id) === uid) {
      // a raider who went silent for 2 minutes can't bring the raid back by reporting late: it resets
      if (raw.empty_since == null && t - Number(raw.inside_at ?? raw.started_at) >= RAID_RULES.emptyResetMs) {
        const f = this.failRaid(propertyId, { raiderKilled: false, status: "reset" });
        return { ok: true, didReset: true, outcome: "reset", failedLockUntil: f.failedLockUntil, raid: null };
      }
      const r = this.noteActivity(propertyId, inside ? 1 : 0);
      return { ...r, raid: r.didReset ? null : this.view(this.activeRow(propertyId), uid) };
    }
    const row = this.live(propertyId);
    if (!row) return { ok: false, error: "No active raid.", status: 404, over: true };
    if (Number(row.owner_id) === uid) {
      this.q("UPDATE active_raids SET owner_room_at = ? WHERE property_id = ?", inRoom ? t : null, propertyId);
      return { ok: true, raid: this.view(this.activeRow(propertyId), uid) };
    }
    return { ok: false, error: "You're not in this raid.", status: 403 };
  }

  /**
   * The raider ends their raid (/api/raid/end): "died" (killed: 2 h ban on this house plus the 1 h lock), anything
   * else ("left", "quit") a failed raid (1 h lock). Only the raider can end it; the owner wins by holding out.
   */
  endByRaider(uid, propertyId, why) {
    const row = this.live(propertyId);
    if (!row) {
      const last = this.q("SELECT raider_id, status FROM active_raids WHERE property_id = ?", propertyId)[0];
      if (last && Number(last.raider_id) === uid && ENDED.has(last.status)) return { ok: true, already: true, outcome: last.status };
      return { ok: false, error: "No active raid.", status: 404 };
    }
    if (Number(row.raider_id) !== uid) return { ok: false, error: "Only the raider can end the raid.", status: 403 };
    return this.failRaid(propertyId, { raiderKilled: why === "died" });
  }

  // 33.5's /api/loss: a raider who reports their own death while in a raid was killed (39.5: the 2 h ban)
  raiderDied(uid) {
    const ids = this.q("SELECT property_id FROM active_raids WHERE raider_id = ? AND status = 'active'", uid).map((r) => r.property_id);
    return ids.map((id) => this.failRaid(id, { raiderKilled: true })).filter((r) => r.ok);
  }

  /**
   * Completes the 39.4 takeover:
   * - Raider pays list price (80% to old owner's bank, 20% removed)
   * - Security resets to level 1
   * - Vault splits 10% to raider cash, 90% to old owner as cash at next spawn
   * - Locker: 2 random weapons to raider, rest to old owner's motel locker (overflow sold at 50%)
   * - Registered garage cars at this home move to impound free (due = 0)
   * Everything that could refuse (the raider's money, their 2-house limit) is checked before the first write.
   */
  completeTakeover(propertyId, { rng = Math.random } = {}) {
    const row = this.activeRow(propertyId);
    if (!row) return { ok: false, error: "No active raid.", captured: false };
    const ownerId = Number(row.owner_id);
    const raiderId = Number(row.raider_id);
    const price = Number(row.price);
    const t = this.now();
    const tag = `raid:${propertyId}:${t}`;

    if (this.ownerOf(propertyId) !== ownerId) {   // changed hands some other way: nothing to take
      this.endRaid(propertyId, "ended");
      return { ok: false, error: "The house changed hands.", captured: false, failed: true };
    }
    const bal = this.wallet.balance(raiderId);
    if (bal.cash + bal.bank < price) {
      this.failRaid(propertyId, { raiderKilled: false });
      return { ok: false, error: "Raider no longer has the full buyout price.", captured: false, failed: true };
    }
    if (this.guardedHeld(raiderId) >= MAX_GUARDED) {
      this.failRaid(propertyId, { raiderKilled: false });
      return { ok: false, error: `You can hold at most ${MAX_GUARDED} guarded homes.`, captured: false, failed: true };
    }

    // 1. Charge raider full list price (20% removed from the economy)
    this.wallet.change(raiderId, price, "home", tag);
    const buyout = computeBuyoutSplit(price);
    // 2. Credit 80% strictly to old owner's bank
    this.creditWallet(ownerId, { bank: buyout.ownerBank, reason: "raid_buyout", source: tag });

    // 3. Vault 10/90 split (the vault's income worked out up to now first: 39.2)
    if (this.prop && typeof this.prop.accrue === "function") this.prop.accrue(ownerId, propertyId);
    const vRow = this.q(
      "SELECT cash FROM home_vaults WHERE user_id = ? AND prop_id = ?",
      ownerId,
      propertyId
    )[0];
    const vaultCash = vRow ? Math.max(0, Number(vRow.cash) || 0) : 0;
    const vaultSplit = computeVaultSplit(vaultCash);
    if (vaultSplit.raiderCut > 0) {
      this.creditWallet(raiderId, { cash: vaultSplit.raiderCut, reason: "raid_vault", source: tag });
    }
    if (vaultSplit.ownerCash > 0) {
      this.q(
        `INSERT INTO raid_pending_cash (user_id, property_id, amount, reason, created_at)
         VALUES (?, ?, ?, 'vault_90', ?)`,
        ownerId,
        propertyId,
        vaultSplit.ownerCash,
        t
      );
    }

    // 4. Transfer deed (the new owner paid the list price) and reset vault row; security resets to 1 (39.1)
    this.q(
      "UPDATE owned_properties SET user_id = ?, bought = ?, price = ? WHERE prop_id = ? AND user_id = ?",
      raiderId,
      t,
      price,
      propertyId,
      ownerId
    );
    this.q("DELETE FROM home_vaults WHERE user_id = ? AND prop_id = ?", ownerId, propertyId);
    this.q(
      `INSERT INTO home_vaults (user_id, prop_id, cash, accrued, earned)
       VALUES (?, ?, 0, ?, 0)
       ON CONFLICT(user_id, prop_id) DO UPDATE SET cash = 0, accrued = excluded.accrued, earned = 0`,
      raiderId,
      propertyId,
      t
    );
    if (this.prop && typeof this.prop.resetSecurity === "function") this.prop.resetSecurity(propertyId);

    // 5. Transfer locker weapons (2 random -> raider; rest -> owner motel locker; overflow sold at 50%)
    const stored = this.q(
      "SELECT slot, weapon, ammo FROM lockers WHERE user_id = ? AND home = ? ORDER BY slot",
      ownerId,
      propertyId
    );
    const motelUsed = new Set(
      this.q("SELECT slot FROM lockers WHERE user_id = ? AND home = 'motel'", ownerId).map((r) => Number(r.slot))
    );
    const motelFreeSlots = [];
    const motelCap = PROPERTY.motel?.locker ?? 2;
    for (let s = 0; s < motelCap; s++) {
      if (!motelUsed.has(s)) motelFreeSlots.push(s);
    }
    const lockerPlan = planLockerTransfer(stored, {
      motelSlots: motelFreeSlots.length,
      weaponPrice: (w) => GUNS[w] || 0,
      rng,
    });
    this.q("DELETE FROM lockers WHERE user_id = ? AND home = ?", ownerId, propertyId);
    for (const g of lockerPlan.toRaider) {
      this.q(
        `INSERT OR IGNORE INTO owned_weapons (user_id, weapon, at, how) VALUES (?, ?, ?, 'raid')`,
        raiderId,
        g.weapon,
        t
      );
    }
    // the guns that leave the old owner (to the raider, or sold) stop being theirs (36.1's owned list)
    for (const g of [...lockerPlan.toRaider, ...lockerPlan.overflow]) {
      this.q("DELETE FROM owned_weapons WHERE user_id = ? AND weapon = ?", ownerId, g.weapon);
    }
    lockerPlan.toMotel.forEach((g, idx) => {
      const slot = motelFreeSlots[idx];
      this.q(
        `INSERT OR REPLACE INTO lockers (user_id, home, slot, weapon, ammo, at) VALUES (?, 'motel', ?, ?, ?, ?)`,
        ownerId,
        slot,
        g.weapon,
        Number(g.ammo) || 0,
        t
      );
    });
    if (lockerPlan.overflowPayout > 0) {
      this.creditWallet(ownerId, {
        bank: lockerPlan.overflowPayout,
        reason: "raid_locker_sale",
        source: tag,
      });
    }

    // 6. Registered garage cars move to impound free to collect (due = 0 marks it free: worker/vehicles.js release)
    const carsBefore = this.q(
      "SELECT id FROM vehicles WHERE owner = ? AND home = ? AND status = 'registered'",
      ownerId,
      propertyId
    );
    if (carsBefore.length > 0) {
      this.q(
        `UPDATE vehicles SET state = 'impound', home = 'impound', due = 0
         WHERE owner = ? AND home = ? AND status = 'registered'`,
        ownerId,
        propertyId
      );
    }

    // 7. End raid + unlock passive timer + 24h new-owner raid shield
    const newOwnerShieldUntil = this.protectNewOwner(propertyId, t);
    this.endRaid(propertyId, "captured");

    return {
      ok: true,
      captured: true,
      propertyId,
      oldOwnerId: ownerId,
      newOwnerId: raiderId,
      securityResetTo: 1,
      newOwnerShieldUntil,
      buyout,
      vault: vaultSplit,
      locker: {
        toRaider: lockerPlan.toRaider.map((g) => g.weapon),
        toMotel: lockerPlan.toMotel.map((g) => g.weapon),
        overflow: lockerPlan.overflow,
        overflowPayout: lockerPlan.overflowPayout,
      },
      impoundedCars: carsBefore.map((c) => Number(c.id)),
    };
  }

  /**
   * Pays pending 90% vault cash to the old owner once at next spawn.
   */
  claimSpawnCash(uid) {
    const rows = this.q(
      "SELECT id, property_id, amount, reason FROM raid_pending_cash WHERE user_id = ? ORDER BY id",
      uid
    );
    if (!rows.length) return { ok: true, claimed: 0, items: [] };
    let total = 0;
    for (const r of rows) {
      const amt = Math.max(0, Number(r.amount) || 0);
      if (amt > 0) {
        try {
          this.creditWallet(uid, {
            cash: amt,
            reason: "raid_vault_owner",
            source: `pending:${r.id}:${r.property_id}`,
          });
        } catch (e) {
          if (!/already processed/i.test(e.message)) throw e;   // paid before: just drop the row
        }
        total += amt;
      }
      this.q("DELETE FROM raid_pending_cash WHERE id = ?", r.id);
    }
    return {
      ok: true,
      claimed: total,
      items: rows.map((r) => ({ propertyId: r.property_id, amount: Number(r.amount), reason: r.reason })),
      ...this.wallet.balance(uid),
    };
  }

  pendingCash(uid) {
    return Number(this.q("SELECT COALESCE(SUM(amount), 0) AS s FROM raid_pending_cash WHERE user_id = ?", uid)[0].s) || 0;
  }

  // what the raider and the owner see of a raid (anyone else: only that it's on)
  view(row, uid) {
    if (!row) return null;
    const raiderId = Number(row.raider_id), ownerId = Number(row.owner_id);
    const role = uid === raiderId ? "raider" : uid === ownerId ? "owner" : "other";
    const t = this.now();
    const captureMs = Number(row.capture_ms) || 0;
    const base = { propertyId: row.property_id, role, active: row.status === "active", status: row.status, level: Number(row.level) || 1 };
    if (role === "other") return base;
    const emptyFrom = row.empty_since != null ? Number(row.empty_since) : Number(row.inside_at ?? row.started_at);
    const ownerInRoom = row.owner_room_at != null && t - Number(row.owner_room_at) <= RAID_NET.contestMs;
    return {
      ...base,
      raider: this.nameOf(raiderId),
      owner: this.nameOf(ownerId),
      price: Number(row.price),
      startedAt: Number(row.started_at),
      defendAvailable: !row.defend_used,
      captureMs,
      captureHoldMs: RAID_RULES.captureHoldMs,
      progressPct: Math.min(100, Math.round((captureMs / RAID_RULES.captureHoldMs) * 100)),
      ownerInRoom,
      contested: ownerInRoom && row.capture_at != null && t - Number(row.capture_at) <= RAID_NET.captureGapMs,
      empty: row.empty_since != null,
      resetInMs: row.status === "active" ? Math.max(0, RAID_RULES.emptyResetMs - (t - emptyFrom)) : 0,
    };
  }

  /**
   * /api/raid/state: with an id, what the For sale sign and the raid HUD need for that house (kit price, can I buy a
   * kit / start, cooldowns, security level, the raid if I'm in it); without, my raids (as raider or owner) and the
   * cash waiting for my next spawn.
   */
  state(uid, propertyId) {
    if (propertyId == null || propertyId === "") {
      const ids = this.q("SELECT property_id FROM active_raids WHERE (raider_id = ? OR owner_id = ?) AND status = 'active'", uid, uid).map((r) => r.property_id);
      const raids = ids.map((id) => this.live(id)).filter(Boolean).map((r) => this.view(r, uid));
      return { ok: true, raids, pendingCash: this.pendingCash(uid) };
    }
    const prop = PROPERTY[String(propertyId)];
    if (!prop) return { ok: false, error: "No such home.", status: 404 };
    if (!isGuarded(prop)) return { ok: true, id: prop.id, guarded: false };
    const row = this.live(prop.id);
    const ownerId = this.ownerOf(prop.id);
    const cd = this.cooldownsFor(uid, prop.id);
    const t = this.now();
    const kit = this.kitBlock(uid, prop.id);
    const start = row ? { error: "This property is already under raid." } : this.startBlock(uid, prop.id, row);
    return {
      ok: true,
      id: prop.id,
      guarded: true,
      price: prop.price,
      owner: ownerId ? this.nameOf(ownerId) : null,
      mine: ownerId === uid,
      ownerOnline: ownerId ? !!this.isOnline(ownerId) : false,
      level: this.levelOf(prop.id),
      kitCost: breachKitCost(prop),
      hasKit: this.hasKit(uid, prop.id),
      canBuyKit: !kit,
      kitError: kit ? kit.error : null,
      canStart: !start,
      startError: start ? start.error : null,
      shieldUntil: cd.newOwnerShieldUntil > t ? cd.newOwnerShieldUntil : 0,
      lockUntil: cd.failedLockUntil > t ? cd.failedLockUntil : 0,
      bannedUntil: cd.raiderBannedUntil > t ? cd.raiderBannedUntil : 0,
      raid: row ? this.view(row, uid) : null,
      now: t,
    };
  }

  // one entry point for world.js (a signed-in user u = { id, name }); the answer's status, if any, is the HTTP status
  handle(path, b, u) {
    const id = typeof b.id === "string" ? b.id : "";
    switch (path) {
      case "/api/raid/state": return this.state(u.id, id || null);
      case "/api/raid/kit": return this.buyBreachKit(u.id, id);
      case "/api/raid/start": return this.startRaid(u.id, id);
      case "/api/raid/alerts": return { ok: true, alerts: this.alertsForOwner(u.id), trespass: this.trespassFor(u.id), pendingCash: this.pendingCash(u.id) };
      case "/api/raid/defend": return this.useDefend(u.id, id);
      case "/api/raid/activity": return b.trespass === true ? this.trespass(u.id, id) : this.activity(u.id, id, { inside: b.inside === true, inRoom: b.inRoom === true });
      case "/api/raid/capture": return this.captureTick(u.id, id, b.inRoom === true);
      case "/api/raid/end": return this.endByRaider(u.id, id, b.why === "died" ? "died" : "left");
      case "/api/raid/spawn-cash": return this.claimSpawnCash(u.id);
      default: return { ok: false, error: "unknown", status: 404 };
    }
  }
}
