/*
  Online plan 39.3: Raid start, breach kit (2% of price from fixer), owner alert &
  one-time Defend button, passive/property lock hooks, and 2-minute empty-property reset.

  Standalone server module: export RAIDS_SCHEMA + class Raids so worker/db.js and
  worker/world.js can mount it cleanly once in-flight migrations settle (see docs/handoff/raids.md).
  The server decides ownership, funds, kits, online status, and raid locks; the browser only asks.
*/
import { PROPERTY, isGuarded } from "../src/game/property-data.js";
import { RAID_RULES, breachKitCost, canStartRaid } from "../src/game/raids.js";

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
    empty_since INTEGER,
    status TEXT NOT NULL DEFAULT 'active'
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
      `SELECT property_id, owner_id, raider_id, price, kit_cost, started_at, defend_used, empty_since, status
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

  /**
   * Buys a breach kit from the fixer for a guarded property (2% of list price).
   * Refuses non-guarded properties, unowned/own properties, offline owners, and duplicate kits.
   */
  buyBreachKit(uid, propertyId) {
    const prop = PROPERTY[propertyId];
    if (!prop || !isGuarded(prop)) return { ok: false, error: "Only guarded properties need a breach kit.", status: 400 };
    const ownerId = this.ownerOf(propertyId);
    if (!ownerId) return { ok: false, error: "Nobody owns this property.", status: 404 };
    if (ownerId === uid) return { ok: false, error: "You can't buy a breach kit for your own house.", status: 400 };
    if (!this.isOnline(ownerId)) return { ok: false, error: "The owner must be online.", status: 409 };
    if (this.hasKit(uid, propertyId)) return { ok: false, error: "You already have a breach kit for this house.", status: 409 };

    const cost = breachKitCost(prop);
    const t = this.now();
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
   * Starts a raid if the owner is online, the raider holds the full list price in
   * cash + bank, and the raider owns a breach kit (consumed on start).
   */
  startRaid(uid, propertyId) {
    const prop = PROPERTY[propertyId];
    const ownerId = prop ? this.ownerOf(propertyId) : null;
    const w = this.wallet.balance(uid);
    const check = canStartRaid({
      property: prop,
      ownerId,
      ownerOnline: ownerId != null && Boolean(this.isOnline(ownerId)),
      raiderId: uid,
      raiderCash: w?.cash ?? 0,
      raiderBank: w?.bank ?? 0,
      hasBreachKit: this.hasKit(uid, propertyId),
      activeRaid: this.isRaided(propertyId),
    });
    if (!check.ok) return { ok: false, error: check.error, status: 409 };

    const kit = this.q("SELECT cost FROM raid_kits WHERE user_id = ? AND property_id = ?", uid, propertyId)[0];
    this.q("DELETE FROM raid_kits WHERE user_id = ? AND property_id = ?", uid, propertyId);

    const t = this.now();
    this.q(
      `INSERT INTO active_raids (property_id, owner_id, raider_id, price, kit_cost, started_at, defend_used, empty_since, status)
       VALUES (?, ?, ?, ?, ?, ?, 0, NULL, 'active')
       ON CONFLICT(property_id) DO UPDATE SET
         owner_id = excluded.owner_id,
         raider_id = excluded.raider_id,
         price = excluded.price,
         kit_cost = excluded.kit_cost,
         started_at = excluded.started_at,
         defend_used = 0,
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
      this.endRaid(propertyId, "reset");
      return { ok: true, didReset: true, status: "reset" };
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
}
