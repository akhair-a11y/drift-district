/*
  Online plan 39.3: Raid start, breach kit (2% of price from fixer), owner alert &
  one-time Defend button, passive/property lock hooks, and 2-minute empty-property reset.

  Standalone server module: export RAIDS_SCHEMA + class Raids so worker/db.js and
  worker/world.js can mount it cleanly once in-flight migrations settle (see docs/handoff/raids.md).
  The server decides ownership, funds, kits, online status, and raid locks; the browser only asks.
*/
import { PROPERTY, isGuarded } from "../src/game/property-data.js";
import {
  RAID_RULES,
  breachKitCost,
  canStartRaid,
  computeBuyoutSplit,
  computeVaultSplit,
  planLockerTransfer,
} from "../src/game/raids.js";
import { GUNS } from "./prices.js";

export const RAIDS_SCHEMA = `
  CREATE TABLE IF NOT EXISTS raid_kits (
    user_id INTEGER NOT NULL,
    property_id TEXT NOT NULL,
    cost INTEGER NOT NULL,
    bought_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, property_id)
  );
  CREATE TABLE IF NOT EXISTS active_raids (
    property_id TEXT PRIMARY KEY,
    owner_id INTEGER NOT NULL,
    raider_id INTEGER NOT NULL,
    price INTEGER NOT NULL,
    kit_cost INTEGER NOT NULL,
    started_at INTEGER NOT NULL,
    defend_used INTEGER NOT NULL DEFAULT 0,
    capture_ms INTEGER NOT NULL DEFAULT 0,
    empty_since INTEGER,
    status TEXT NOT NULL DEFAULT 'active'
  );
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

export class Raids {
  /**
   * @param {object} sql - Durable Object SQL storage (`sql.exec(q, ...args)`).
   * @param {() => number} now - Server clock (ms).
   * @param {{ prop: object, wallet: object, passive?: object, isOnline?: (uid: number) => boolean }} deps
   */
  constructor(sql, now = () => Date.now(), { prop, wallet, passive = null, isOnline = () => false } = {}) {
    this.sql = sql;
    this.now = now;
    this.prop = prop;
    this.wallet = wallet;
    this.passive = passive;
    this.isOnline = isOnline;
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

  activeRow(propertyId) {
    return this.q(
      `SELECT property_id, owner_id, raider_id, price, kit_cost, started_at, defend_used, capture_ms, empty_since, status
       FROM active_raids WHERE property_id = ? AND status = 'active'`,
      propertyId
    )[0] || null;
  }

  hasKit(uid, propertyId) {
    return !!this.q("SELECT 1 FROM raid_kits WHERE user_id = ? AND property_id = ?", uid, propertyId)[0];
  }

  isRaided(propertyId) {
    return !!this.activeRow(propertyId);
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

  /**
   * Grants 24-hour raid protection to a new owner (called on capture or property purchase).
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
  failRaid(propertyId, { raiderKilled = false } = {}) {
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
    this.endRaid(propertyId, raiderKilled ? "raider_killed" : "failed");
    return {
      ok: true,
      propertyId,
      raiderId: Number(row.raider_id),
      raiderKilled: Boolean(raiderKilled),
      failedLockUntil,
      raiderBannedUntil,
    };
  }

  /**
   * Buys a breach kit from the fixer for a guarded property (2% of list price).
   * Refuses non-guarded properties, unowned/own properties, offline owners, active cooldowns, and duplicate kits.
   */
  buyBreachKit(uid, propertyId) {
    const prop = PROPERTY[propertyId];
    if (!prop || !isGuarded(prop)) return { ok: false, error: "Only guarded properties need a breach kit.", status: 400 };
    const ownerId = this.ownerOf(propertyId);
    if (!ownerId) return { ok: false, error: "Nobody owns this property.", status: 404 };
    if (ownerId === uid) return { ok: false, error: "You can't buy a breach kit for your own house.", status: 400 };
    if (!this.isOnline(ownerId)) return { ok: false, error: "The owner must be online.", status: 409 };
    const t = this.now();
    const cd = this.cooldownsFor(uid, propertyId);
    if (cd.newOwnerShieldUntil > t) return { ok: false, error: "This new owner is protected for 24 hours.", status: 409 };
    if (cd.failedLockUntil > t) return { ok: false, error: "This house is locked down after a failed raid.", status: 409 };
    if (cd.raiderBannedUntil > t) return { ok: false, error: "You were killed here recently — wait 2 hours before raiding again.", status: 409 };
    if (this.hasKit(uid, propertyId)) return { ok: false, error: "You already have a breach kit for this house.", status: 409 };

    const cost = breachKitCost(prop);
    try {
      this.wallet.change(uid, cost, "fee", "raid_kit:" + propertyId + ":" + t);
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
    return { ok: true, propertyId, cost, boughtAt: t };
  }

  /**
   * Starts a raid if the owner is online, no cooldown/protection blocks it, the raider
   * holds the full list price in cash + bank, and the raider owns a breach kit (consumed on start).
   */
  startRaid(uid, propertyId) {
    const prop = PROPERTY[propertyId];
    const ownerId = prop ? this.ownerOf(propertyId) : null;
    const w = this.wallet.balance(uid);
    const t = this.now();
    const check = canStartRaid({
      property: prop,
      ownerId,
      ownerOnline: ownerId != null && Boolean(this.isOnline(ownerId)),
      raiderId: uid,
      raiderCash: w?.cash ?? 0,
      raiderBank: w?.bank ?? 0,
      hasBreachKit: this.hasKit(uid, propertyId),
      activeRaid: this.isRaided(propertyId),
      cooldowns: this.cooldownsFor(uid, propertyId),
      nowMs: t,
    });
    if (!check.ok) return { ok: false, error: check.error, status: 409 };

    const kit = this.q("SELECT cost FROM raid_kits WHERE user_id = ? AND property_id = ?", uid, propertyId)[0];
    this.q("DELETE FROM raid_kits WHERE user_id = ? AND property_id = ?", uid, propertyId);

    this.q(
      `INSERT INTO active_raids (property_id, owner_id, raider_id, price, kit_cost, started_at, defend_used, capture_ms, empty_since, status)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, NULL, 'active')
       ON CONFLICT(property_id) DO UPDATE SET
         owner_id = excluded.owner_id,
         raider_id = excluded.raider_id,
         price = excluded.price,
         kit_cost = excluded.kit_cost,
         started_at = excluded.started_at,
         defend_used = 0,
         capture_ms = 0,
         empty_since = NULL,
         status = 'active'`,
      propertyId,
      ownerId,
      uid,
      prop.price,
      kit ? Number(kit.cost) : check.breachKitCost,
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
        price: prop.price,
        kitCost: kit ? Number(kit.cost) : check.breachKitCost,
        startedAt: t,
        defendAvailable: true,
      },
    };
  }

  /**
   * Returns active raid alerts for a defending owner.
   */
  alertsForOwner(ownerId) {
    return this.q(
      `SELECT property_id, raider_id, price, started_at, defend_used
       FROM active_raids WHERE owner_id = ? AND status = 'active'`,
      ownerId
    ).map((r) => ({
      propertyId: r.property_id,
      raiderId: Number(r.raider_id),
      price: Number(r.price),
      startedAt: Number(r.started_at),
      defendAvailable: !r.defend_used,
    }));
  }

  /**
   * Consumes the owner's one-time Defend button during an active raid.
   */
  useDefend(uid, propertyId) {
    const row = this.activeRow(propertyId);
    if (!row) return { ok: false, error: "No active raid on this property.", status: 404 };
    if (Number(row.owner_id) !== uid) return { ok: false, error: "Only the owner can use Defend.", status: 403 };
    if (row.defend_used) return { ok: false, error: "Defend button already used.", status: 409 };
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
      if (row.empty_since != null) {
        this.q("UPDATE active_raids SET empty_since = NULL WHERE property_id = ?", propertyId);
      }
      return { ok: true, didReset: false, emptySince: null };
    }
    const emptySince = row.empty_since != null ? Number(row.empty_since) : t;
    if (row.empty_since == null) {
      this.q("UPDATE active_raids SET empty_since = ? WHERE property_id = ?", emptySince, propertyId);
    }
    if (t - emptySince >= RAID_RULES.emptyResetMs) {
      const f = this.failRaid(propertyId, { raiderKilled: false });
      return { ok: true, didReset: true, status: "reset", failedLockUntil: f.failedLockUntil };
    }
    return { ok: true, didReset: false, emptySince, remainingMs: RAID_RULES.emptyResetMs - (t - emptySince) };
  }

  /**
   * Ends an active raid and releases passive-mode raid lock (starts 5-min post-raid timer).
   */
  endRaid(propertyId, status = "ended") {
    const row = this.activeRow(propertyId);
    if (!row) return { ok: false, error: "No active raid." };
    this.q("UPDATE active_raids SET status = ?, empty_since = NULL WHERE property_id = ?", status, propertyId);
    if (this.passive) {
      this.passive.raid(Number(row.raider_id), "end");
      this.passive.raid(Number(row.owner_id), "end");
    }
    return { ok: true, propertyId, status };
  }

  /**
   * Direct ledger-audited credit into cash or bank (ensures exact CHECK amount = cash_delta + bank_delta).
   */
  creditWallet(uid, { cash = 0, bank = 0, reason, source }) {
    const c = Math.max(0, Math.round(Number(cash) || 0));
    const b = Math.max(0, Math.round(Number(bank) || 0));
    const amt = c + b;
    if (amt <= 0) return this.wallet.balance(uid);
    const cur = this.wallet.balance(uid);
    const nextCash = cur.cash + c;
    const nextBank = cur.bank + b;
    this.q("UPDATE wallets SET cash = ?, bank = ? WHERE user_id = ?", nextCash, nextBank, uid);
    this.q(
      `INSERT INTO ledger (user_id, reason, source, at, amount, cash_delta, bank_delta, cash_after, bank_after)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      uid,
      reason,
      source,
      this.now(),
      amt,
      c,
      b,
      nextCash,
      nextBank
    );
    return { cash: nextCash, bank: nextBank };
  }

  /**
   * Advances the 60-second deed terminal capture timer.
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
   * Completes the 39.4 takeover:
   * - Raider pays list price (80% to old owner's bank, 20% removed)
   * - Security resets to level 1
   * - Vault splits 10% to raider cash, 90% to old owner as cash at next spawn
   * - Locker: 2 random weapons to raider, rest to old owner's motel locker (overflow sold at 50%)
   * - Registered garage cars at this home move to impound free (due = 0)
   */
  completeTakeover(propertyId, { rng = Math.random } = {}) {
    const row = this.activeRow(propertyId);
    if (!row) return { ok: false, error: "No active raid.", captured: false };
    const ownerId = Number(row.owner_id);
    const raiderId = Number(row.raider_id);
    const price = Number(row.price);
    const t = this.now();
    const tag = `raid:${propertyId}:${t}`;

    const bal = this.wallet.balance(raiderId);
    if (bal.cash + bal.bank < price) {
      return { ok: false, error: "Raider no longer has the full buyout price.", captured: false };
    }

    // 1. Charge raider full list price (20% removed from the economy)
    this.wallet.change(raiderId, price, "home", tag);
    const buyout = computeBuyoutSplit(price);
    // 2. Credit 80% strictly to old owner's bank
    this.creditWallet(ownerId, { bank: buyout.ownerBank, reason: "raid_buyout", source: tag });

    // 3. Vault 10/90 split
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

    // 4. Transfer deed and reset vault row (security resets to 1)
    this.q(
      "UPDATE owned_properties SET user_id = ?, bought = ? WHERE prop_id = ? AND user_id = ?",
      raiderId,
      t,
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

    // 6. Registered garage cars move to impound free to collect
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
      total += amt;
      if (amt > 0) {
        this.creditWallet(uid, {
          cash: amt,
          reason: "raid_vault_owner",
          source: `pending:${r.id}:${r.property_id}`,
        });
      }
      this.q("DELETE FROM raid_pending_cash WHERE id = ?", r.id);
    }
    return {
      ok: true,
      claimed: total,
      items: rows.map((r) => ({ propertyId: r.property_id, amount: Number(r.amount), reason: r.reason })),
    };
  }
}
