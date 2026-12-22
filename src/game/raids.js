// Online plan 39.3: Raid start, breach kit, one-time Defend button, outside-blast rule,
// outside guards rushing attackers, and 2-minute empty-property guard reset.
// Pure JS (zero DOM / Three.js imports) shared by the browser client, worker/raids.js,
// and headless Node checks.
import {
  HOUSE_GUARD_TUNING,
  applyGuardDamage,
  isInsideProperty,
  resetHouseGuards,
} from "./house-guards.js";
import { PROPERTY, isGuarded } from "./property-data.js";

export const RAID_RULES = Object.freeze({
  breachKitPct: 0.02, // 2% of property list price, bought from the fixer
  emptyResetMs: 2 * 60 * 1000, // 2 minutes with nobody on the property resets guards
  outsideExplosiveMult: HOUSE_GUARD_TUNING.outsideExplosiveMult, // 0.25x from outside property line
  defendUses: 1, // owner gets a one-time Defend button
  // Stage 39.4 takeover rules
  captureHoldMs: 60 * 1000, // hold the deed terminal 60 s with no defender in the room
  buyoutOwnerPct: 0.8, // 80% of list price to old owner's bank
  buyoutBurnPct: 0.2, // 20% removed from economy
  vaultRaiderPct: 0.1, // 10% of vault cash to raider
  vaultOwnerPct: 0.9, // 90% of vault cash to old owner at next spawn
  lockerRaiderTake: 2, // 2 random weapons go to the raider
  lockerOverflowSellPct: 0.5, // overflow sold at 50% of gun price
  // Stage 39.5 cooldowns & protections
  raiderKilledCooldownMs: 2 * 60 * 60 * 1000, // 2 hours before a killed raider can hit that house again
  failedRaidCooldownMs: 60 * 60 * 1000, // 1 hour lock after a failed raid
  newOwnerShieldMs: 24 * 60 * 60 * 1000, // 24 hours protection for a new owner
});

function resolveProp(propertyOrId) {
  if (!propertyOrId) return null;
  if (typeof propertyOrId === "string") return PROPERTY[propertyOrId] || null;
  return typeof propertyOrId === "object" ? propertyOrId : null;
}

/**
 * Whole-dollar cost of the fixer's breach kit for a guarded property (2% of list price).
 */
export function breachKitCost(propertyOrPrice) {
  if (typeof propertyOrPrice === "number") {
    return Number.isFinite(propertyOrPrice) && propertyOrPrice > 0
      ? Math.round(propertyOrPrice * RAID_RULES.breachKitPct)
      : 0;
  }
  const prop = resolveProp(propertyOrPrice);
  if (!prop || !isGuarded(prop)) return 0;
  return Math.round((Number(prop.price) || 0) * RAID_RULES.breachKitPct);
}

/**
 * Validates whether a raid may begin under 39.3 + 39.5 rules.
 */
export function canStartRaid({
  property,
  ownerId = null,
  ownerOnline = false,
  raiderId = null,
  raiderCash = 0,
  raiderBank = 0,
  hasBreachKit = false,
  activeRaid = false,
  cooldowns = null,
  nowMs = 0,
} = {}) {
  const prop = resolveProp(property);
  if (!prop || !isGuarded(prop)) return { ok: false, error: "Only guarded properties can be raided." };
  if (!ownerId) return { ok: false, error: "Nobody owns this property." };
  if (!raiderId) return { ok: false, error: "Sign in to start a raid." };
  if (ownerId === raiderId) return { ok: false, error: "You can't raid your own property." };
  if (!ownerOnline) return { ok: false, error: "The owner must be online to raid this house." };
  if (activeRaid) return { ok: false, error: "This property is already under raid." };
  if (cooldowns && Number.isFinite(nowMs)) {
    if (cooldowns.newOwnerShieldUntil > nowMs) {
      return { ok: false, error: "This new owner is protected for 24 hours." };
    }
    if (cooldowns.failedLockUntil > nowMs) {
      return { ok: false, error: "This house is locked down after a failed raid." };
    }
    if (cooldowns.raiderBannedUntil > nowMs) {
      return { ok: false, error: "You were killed here recently — wait 2 hours before raiding again." };
    }
  }
  const funds = Math.max(0, Number(raiderCash) || 0) + Math.max(0, Number(raiderBank) || 0);
  if (funds < prop.price) {
    return { ok: false, error: `You need $${prop.price.toLocaleString()} in cash and bank to start this raid.` };
  }
  if (!hasBreachKit) return { ok: false, error: "Buy a breach kit from the fixer first." };
  return { ok: true, propertyId: prop.id, price: prop.price, breachKitCost: breachKitCost(prop) };
}

/**
 * Creates a live raid fight state wrapping a 39.1 house guard system.
 * Immediately dispatches outside patrol guards to rush the attacker.
 */
export function createRaidFightState({
  raidId,
  propertyId,
  ownerId,
  raiderId,
  guardSystem,
  nowMs = 0,
} = {}) {
  if (!guardSystem || !Array.isArray(guardSystem.guards)) {
    throw new Error("createRaidFightState requires a 39.1 guardSystem.");
  }
  const guards = Object.freeze(
    guardSystem.guards.map((g) =>
      g.role === "outside"
        ? Object.freeze({ ...g, alerted: true, rushing: true, targetId: raiderId })
        : Object.freeze({ ...g, alerted: true, targetId: raiderId })
    )
  );
  const nextGuardSys = Object.freeze({
    ...guardSystem,
    guards,
    alarmActive: true,
    alarmedBy: raiderId,
    nowMs: Number.isFinite(nowMs) ? nowMs : guardSystem.nowMs,
  });

  return Object.freeze({
    raidId: String(raidId ?? `${propertyId}:${nowMs}`),
    propertyId: String(propertyId ?? guardSystem.propertyId),
    ownerId,
    raiderId,
    guards: nextGuardSys,
    defendUsed: false,
    captureMs: 0,
    emptySinceMs: null,
    resetCount: 0,
    status: "active", // "active" | "reset" | "ended"
    nowMs: Number.isFinite(nowMs) ? nowMs : 0,
  });
}

/**
 * Consumes the owner's one-time Defend button teleport/rally action.
 */
export function useDefendButton(state, userId) {
  if (!state || state.status !== "active") {
    return { ok: false, error: "No active raid.", state };
  }
  if (userId !== state.ownerId) {
    return { ok: false, error: "Only the owner can defend this house.", state };
  }
  if (state.defendUsed) {
    return { ok: false, error: "Defend button was already used for this raid.", state };
  }
  return {
    ok: true,
    state: Object.freeze({ ...state, defendUsed: true }),
  };
}

/**
 * Applies damage to a guard during a raid. If `attackerPos` is given, automatically
 * detects whether the blast came from outside the property line (25% damage cap).
 */
export function applyRaidDamage(
  state,
  guardId,
  amount,
  { explosive = false, fromOutside = null, attackerPos = null } = {}
) {
  const outside =
    fromOutside !== null
      ? Boolean(fromOutside)
      : attackerPos
        ? !isInsideProperty(state.guards, attackerPos)
        : false;
  const res = applyGuardDamage(state.guards, guardId, amount, { explosive, fromOutside: outside });
  return {
    state: Object.freeze({ ...state, guards: res.system }),
    applied: res.applied,
    killed: res.killed,
    fromOutside: outside,
  };
}

/**
 * Tracks when nobody is on the property; resets guards cleanly after 2 minutes empty.
 */
export function stepRaidEmptyReset(state, { playersInside = 0, nowMs = state.nowMs } = {}) {
  if (!state || state.status !== "active") {
    return { state, didReset: false };
  }
  const t = Number.isFinite(nowMs) ? nowMs : state.nowMs;
  if (playersInside > 0) {
    return {
      state: Object.freeze({ ...state, emptySinceMs: null, nowMs: t }),
      didReset: false,
    };
  }
  const emptySinceMs = state.emptySinceMs == null ? t : state.emptySinceMs;
  if (t - emptySinceMs >= RAID_RULES.emptyResetMs) {
    return {
      state: Object.freeze({
        ...state,
        guards: resetHouseGuards(state.guards),
        emptySinceMs: null,
        resetCount: state.resetCount + 1,
        status: "reset",
        nowMs: t,
      }),
      didReset: true,
    };
  }
  return {
    state: Object.freeze({ ...state, emptySinceMs, nowMs: t }),
    didReset: false,
  };
}

/**
 * Exact integer 80/20 buy-out split (80% to old owner's bank, 20% removed).
 */
export function computeBuyoutSplit(price) {
  const total = Math.max(0, Math.round(Number(price) || 0));
  const ownerBank = Math.round(total * RAID_RULES.buyoutOwnerPct);
  const removed = total - ownerBank;
  return { total, ownerBank, removed };
}

/**
 * Exact integer 10/90 vault split (10% to raider, 90% to old owner at next spawn).
 */
export function computeVaultSplit(vaultCash) {
  const total = Math.max(0, Math.round(Number(vaultCash) || 0));
  const raiderCut = Math.floor(total * RAID_RULES.vaultRaiderPct);
  const ownerCash = total - raiderCut;
  return { total, raiderCut, ownerCash };
}

/**
 * Advances the 60-second deed terminal capture timer.
 * Only advances while the raider is in the office with NO defender inside.
 */
export function stepCaptureTerminal(
  state,
  { raiderInRoom = false, defenderInRoom = false, dtMs = 0 } = {}
) {
  if (!state || state.status !== "active") {
    const pct = state ? Math.min(100, Math.round(((state.captureMs || 0) / RAID_RULES.captureHoldMs) * 100)) : 0;
    return { state, captured: false, contested: false, progressPct: pct };
  }
  const safeDt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  const contested = Boolean(raiderInRoom && defenderInRoom);
  const prevMs = Number.isFinite(state.captureMs) ? state.captureMs : 0;
  const nextMs =
    raiderInRoom && !defenderInRoom
      ? Math.min(RAID_RULES.captureHoldMs, prevMs + safeDt)
      : prevMs;
  const captured = nextMs >= RAID_RULES.captureHoldMs;
  const nextState = Object.freeze({
    ...state,
    captureMs: nextMs,
    status: captured ? "captured" : state.status,
  });
  return {
    state: nextState,
    captured,
    contested,
    progressPct: Math.min(100, Math.round((nextMs / RAID_RULES.captureHoldMs) * 100)),
  };
}

/**
 * Plans the 39.4 weapon locker transfer on takeover:
 * - Up to 2 random guns go to the raider
 * - Remaining guns go to the old owner's motel locker (up to `motelSlots`)
 * - Overflow guns are sold at 50% of their catalogue price
 */
export function planLockerTransfer(
  weapons = [],
  { motelSlots = 2, weaponPrice = () => 0, rng = Math.random } = {}
) {
  const pool = [...weapons];
  for (let i = pool.length - 1; i > 0; i--) {
    const r = Math.min(0.999999, Math.max(0, Number(rng()) || 0));
    const j = Math.floor(r * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  const toRaider = pool.slice(0, RAID_RULES.lockerRaiderTake);
  const rest = pool.slice(RAID_RULES.lockerRaiderTake);
  const freeMotel = Math.max(0, Math.floor(Number(motelSlots) || 0));
  const toMotel = rest.slice(0, freeMotel);
  const overflow = rest.slice(freeMotel);
  let overflowPayout = 0;
  const sold = overflow.map((item) => {
    const id = typeof item === "string" ? item : item.weapon;
    const price = Math.max(0, Number(weaponPrice(id)) || 0);
    const value = Math.floor(price * RAID_RULES.lockerOverflowSellPct);
    overflowPayout += value;
    return { weapon: id, value };
  });
  return { toRaider, toMotel, overflow: sold, overflowPayout };
}
