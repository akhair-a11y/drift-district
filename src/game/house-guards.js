// Online plan 39.1: House guards, 5-second warning, security levels, and upkeep rules.
// Pure JS (zero DOM / Three.js imports) so both the game client (mg-npc.js adapter),
// worker/property.js, worker/raids.js (39.3), and headless Node checks share one source of truth.
import { KINDS, PROPERTY, isGuarded } from "./property-data.js";

export const DAY_MS = 24 * 60 * 60 * 1000;

// Street enemy baseline from src/game/mg-npc.js (KINDS.gunman):
// hp: 80, dmg: 9, acc: 0.42, spd: 3.3, range: 30, keep: 10
export const STREET_GUNMAN_BASELINE = Object.freeze({
  hp: 80,
  dmg: 9,
  acc: 0.42,
  spd: 3.3,
  range: 30,
  keep: 10,
});

export const HOUSE_GUARD_TUNING = Object.freeze({
  warningMs: 5000, // 5-second "private property" warning before guards attack
  warningText: "Private property — leave now.",
  alertRadius: 28, // metres: guards call nearby guards when engaging
  baseHp: 150, // armoured guard vs street gunman's 80
  baseDmg: STREET_GUNMAN_BASELINE.dmg * 2, // 18: twice street enemies' damage
  baseAcc: 0.72, // accurate vs street gunman's 0.42
  baseSpd: 3.8,
  baseRange: 34,
  baseKeep: 10,
  heavyHp: 260, // Level 3 Fortress heavy gunner
  heavyDmg: 22,
  heavyAcc: 0.76,
  heavySpd: 2.9,
  heavyRange: 38,
  heavyKeep: 12,
  outsideExplosiveMult: 0.25, // 39.3: explosives from outside property line deal 25%
  cameraRange: 36,
});

export const SECURITY_LEVELS = Object.freeze({
  1: Object.freeze({
    level: 1,
    id: "base",
    label: "Base Guards",
    installPct: 0,
    dailyUpkeepPct: 0,
    extraOutsideGuards: 0,
    cameras: false,
    alarmToOwner: false,
    heavyGunner: false,
    armoredDoors: false,
  }),
  2: Object.freeze({
    level: 2,
    id: "patrol",
    label: "Patrol",
    installPct: 0.1, // 10% of property list price
    dailyUpkeepPct: 0.0025, // 0.25% per real day
    extraOutsideGuards: 4, // +4 outside patrol guards
    cameras: false,
    alarmToOwner: false,
    heavyGunner: false,
    armoredDoors: false,
  }),
  3: Object.freeze({
    level: 3,
    id: "fortress",
    label: "Fortress",
    installPct: 0.15, // 15% of property list price
    dailyUpkeepPct: 0.005, // 0.5% per real day
    extraOutsideGuards: 4, // keeps the 4 outside patrol guards
    cameras: true,
    alarmToOwner: true,
    heavyGunner: true,
    armoredDoors: true, // requires breach charge
  }),
});

function resolveProperty(propertyOrId) {
  if (!propertyOrId) return null;
  if (typeof propertyOrId === "string") return PROPERTY[propertyOrId] || null;
  if (typeof propertyOrId === "object") return propertyOrId;
  return null;
}

function clampLevel(level) {
  const n = Math.trunc(Number(level));
  if (n === 2) return 2;
  if (n === 3) return 3;
  return 1;
}

/**
 * Returns whole-dollar install cost and daily upkeep for a guarded property and security level.
 */
export function securityCosts(propertyOrPrice, level = 1) {
  const lv = SECURITY_LEVELS[clampLevel(level)];
  let price = 0;
  if (typeof propertyOrPrice === "number") {
    price = Number.isFinite(propertyOrPrice) && propertyOrPrice > 0 ? propertyOrPrice : 0;
  } else {
    const prop = resolveProperty(propertyOrPrice);
    if (!prop || !isGuarded(prop)) {
      return { ok: false, error: "Property is not guarded.", level: lv.level, installCost: 0, dailyUpkeep: 0 };
    }
    price = Number(prop.price) || 0;
  }
  return {
    ok: true,
    level: lv.level,
    id: lv.id,
    label: lv.label,
    installCost: Math.round(price * lv.installPct),
    dailyUpkeep: Math.round(price * lv.dailyUpkeepPct),
  };
}

/**
 * Determines the active security level given purchase state and upkeep status.
 * Unpaid upkeep switches paid upgrades (level 2/3) off, dropping back to `fallbackLevel`
 * (default 1, or 2 if level 2 upkeep is still paid when level 3 lapses).
 */
export function effectiveSecurityLevel({
  purchasedLevel = 1,
  upkeepPaid = true,
  paidUntilMs = null,
  nowMs = 0,
  fallbackLevel = 1,
} = {}) {
  const purchased = clampLevel(purchasedLevel);
  if (purchased <= 1) return 1;
  const expired = paidUntilMs != null && Number.isFinite(paidUntilMs) && Number.isFinite(nowMs) && nowMs > paidUntilMs;
  if (!upkeepPaid || expired) {
    const fb = clampLevel(fallbackLevel);
    return Math.min(purchased - 1, Math.max(1, fb));
  }
  return purchased;
}

/**
 * Computes upkeep accrued since `lastPaidMs` from the server's wall clock.
 * Returns `{ due, daysElapsed, dailyUpkeep, activeLevel, switchedOff }`.
 */
export function computeUpkeepDue({
  propertyPrice = 0,
  purchasedLevel = 1,
  lastPaidMs = 0,
  nowMs = 0,
  balance = Infinity,
} = {}) {
  const purchased = clampLevel(purchasedLevel);
  const price = Number.isFinite(propertyPrice) && propertyPrice > 0 ? propertyPrice : 0;
  const { dailyUpkeep } = securityCosts(price, purchased);
  if (purchased <= 1 || dailyUpkeep <= 0) {
    return { due: 0, daysElapsed: 0, dailyUpkeep: 0, activeLevel: 1, switchedOff: false };
  }
  const safeStart = Number.isFinite(lastPaidMs) ? lastPaidMs : nowMs;
  const safeNow = Number.isFinite(nowMs) ? nowMs : safeStart;
  const daysElapsed = Math.max(0, (safeNow - safeStart) / DAY_MS);
  const due = Math.round(daysElapsed * dailyUpkeep);
  const canPay = Number.isFinite(balance) ? balance >= due : true;
  const switchedOff = due > 0 && !canPay;
  return {
    due,
    daysElapsed,
    dailyUpkeep,
    activeLevel: switchedOff ? 1 : purchased,
    switchedOff,
  };
}

function makeGuardDef(id, role, x, z, heavy = false) {
  return Object.freeze({
    id,
    role,
    heavy,
    armor: true,
    hp: heavy ? HOUSE_GUARD_TUNING.heavyHp : HOUSE_GUARD_TUNING.baseHp,
    maxHp: heavy ? HOUSE_GUARD_TUNING.heavyHp : HOUSE_GUARD_TUNING.baseHp,
    dmg: heavy ? HOUSE_GUARD_TUNING.heavyDmg : HOUSE_GUARD_TUNING.baseDmg,
    acc: heavy ? HOUSE_GUARD_TUNING.heavyAcc : HOUSE_GUARD_TUNING.baseAcc,
    spd: heavy ? HOUSE_GUARD_TUNING.heavySpd : HOUSE_GUARD_TUNING.baseSpd,
    range: heavy ? HOUSE_GUARD_TUNING.heavyRange : HOUSE_GUARD_TUNING.baseRange,
    keep: heavy ? HOUSE_GUARD_TUNING.heavyKeep : HOUSE_GUARD_TUNING.baseKeep,
    x,
    z,
    alive: true,
    alerted: false,
    calledBy: null,
    targetId: null,
  });
}

function ringPositions(count, cx, cz, radius, phase = 0) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const a = phase + (i / Math.max(1, count)) * Math.PI * 2;
    pts.push({
      x: Math.round((cx + Math.sin(a) * radius) * 100) / 100,
      z: Math.round((cz + Math.cos(a) * radius) * 100) / 100,
    });
  }
  return pts;
}

/**
 * Builds the guard roster and security features for a property at an active security level.
 * Uses property-data.js KINDS counts: house = 4, villa = 6, mansion = 8.
 */
export function buildGuardRoster(propertyOrId, level = 1, { center = { x: 0, z: 0 }, propertyRadius = 22 } = {}) {
  const prop = resolveProperty(propertyOrId);
  if (!prop || !isGuarded(prop)) {
    return Object.freeze({
      propertyId: prop?.id ?? null,
      kind: prop?.kind ?? null,
      level: 1,
      inside: Object.freeze([]),
      outside: Object.freeze([]),
      heavyGunner: null,
      guards: Object.freeze([]),
      total: 0,
      cameras: false,
      alarmToOwner: false,
      armoredDoors: false,
    });
  }

  const lv = SECURITY_LEVELS[clampLevel(level)];
  const baseCount = KINDS[prop.kind].guards;
  const cx = Number(center.x) || 0;
  const cz = Number(center.z) || 0;
  const rIn = Math.max(4, propertyRadius * 0.4);
  const rOut = Math.max(8, propertyRadius * 0.85);

  const insidePts = ringPositions(baseCount, cx, cz, rIn, 0);
  const inside = insidePts.map((pt, i) => makeGuardDef(`${prop.id}-in-${i + 1}`, "inside", pt.x, pt.z, false));

  const outsidePts = ringPositions(lv.extraOutsideGuards, cx, cz, rOut, Math.PI / 4);
  const outside = outsidePts.map((pt, i) => makeGuardDef(`${prop.id}-out-${i + 1}`, "outside", pt.x, pt.z, false));

  const heavyGunner = lv.heavyGunner
    ? makeGuardDef(`${prop.id}-heavy-1`, "heavy", cx, Math.round((cz + rIn * 0.5) * 100) / 100, true)
    : null;

  const guards = [...inside, ...outside, ...(heavyGunner ? [heavyGunner] : [])];
  return Object.freeze({
    propertyId: prop.id,
    kind: prop.kind,
    level: lv.level,
    inside: Object.freeze(inside),
    outside: Object.freeze(outside),
    heavyGunner,
    guards: Object.freeze(guards),
    total: guards.length,
    cameras: lv.cameras,
    alarmToOwner: lv.alarmToOwner,
    armoredDoors: lv.armoredDoors,
  });
}

/**
 * Returns the mg-npc.js KINDS-compatible stat descriptors for house guards and heavy gunners.
 */
export function houseGuardNpcKinds() {
  return Object.freeze({
    house_guard: Object.freeze({
      hp: HOUSE_GUARD_TUNING.baseHp,
      spd: HOUSE_GUARD_TUNING.baseSpd,
      dmg: HOUSE_GUARD_TUNING.baseDmg,
      gun: true,
      armor: true,
      range: HOUSE_GUARD_TUNING.baseRange,
      keep: HOUSE_GUARD_TUNING.baseKeep,
      rate: Object.freeze([0.65, 1.05]),
      acc: HOUSE_GUARD_TUNING.baseAcc,
      hostile: true,
    }),
    house_heavy: Object.freeze({
      hp: HOUSE_GUARD_TUNING.heavyHp,
      spd: HOUSE_GUARD_TUNING.heavySpd,
      dmg: HOUSE_GUARD_TUNING.heavyDmg,
      gun: true,
      armor: true,
      heavy: true,
      range: HOUSE_GUARD_TUNING.heavyRange,
      keep: HOUSE_GUARD_TUNING.heavyKeep,
      rate: Object.freeze([0.35, 0.55]),
      acc: HOUSE_GUARD_TUNING.heavyAcc,
      hostile: true,
    }),
  });
}

/**
 * Creates a pure, immutable house guard security simulation instance for a guarded property.
 */
export function createHouseGuardSystem({
  property,
  ownerId = null,
  allowedIds = [],
  securityLevel = 1,
  upkeepPaid = true,
  paidUntilMs = null,
  fallbackLevel = 1,
  nowMs = 0,
  center = { x: 0, z: 0 },
  propertyRadius = 22,
} = {}) {
  const prop = resolveProperty(property);
  if (!prop || !isGuarded(prop)) {
    throw new Error(`createHouseGuardSystem requires a guarded property (got ${prop?.id ?? property})`);
  }
  const purchasedLevel = clampLevel(securityLevel);
  const activeLevel = effectiveSecurityLevel({
    purchasedLevel,
    upkeepPaid,
    paidUntilMs,
    nowMs,
    fallbackLevel,
  });
  const cx = Number(center.x) || 0;
  const cz = Number(center.z) || 0;
  const radius = Math.max(6, Number(propertyRadius) || 22);
  const roster = buildGuardRoster(prop, activeLevel, { center: { x: cx, z: cz }, propertyRadius: radius });
  const allowed = Object.freeze([...new Set(allowedIds.filter((id) => typeof id === "string" && id.trim()))]);

  return Object.freeze({
    propertyId: prop.id,
    kind: prop.kind,
    price: prop.price,
    ownerId: ownerId ?? null,
    allowedIds: allowed,
    purchasedLevel,
    activeLevel,
    upkeepSwitchedOff: activeLevel < purchasedLevel,
    center: Object.freeze({ x: cx, z: cz }),
    propertyRadius: radius,
    cameras: roster.cameras,
    alarmToOwner: roster.alarmToOwner,
    armoredDoors: roster.armoredDoors,
    guards: roster.guards,
    trespassers: Object.freeze({}), // actorId -> { enteredAtMs, warnedMs, engaged, spottedByCamera }
    alarmActive: false,
    alarmedBy: null,
    nowMs: Number.isFinite(nowMs) ? nowMs : 0,
  });
}

export function isFriendly(sys, actorId) {
  if (!sys || !actorId) return false;
  if (sys.ownerId && actorId === sys.ownerId) return true;
  return sys.allowedIds.includes(actorId);
}

export function isInsideProperty(sys, pos) {
  if (!sys || !pos) return false;
  const dx = (Number(pos.x) || 0) - sys.center.x;
  const dz = (Number(pos.z) || 0) - sys.center.z;
  return dx * dx + dz * dz <= sys.propertyRadius * sys.propertyRadius;
}

/**
 * Advances guard trespass warnings, hostiles, call-for-help alerts, and Level 3 owner alarms.
 * Returns `{ system, events }`.
 */
export function stepHouseGuards(sys, actors = [], { dtMs = 0, nowMs = null, attackedBy = null } = {}) {
  const safeDt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  const t = Number.isFinite(nowMs) ? nowMs : sys.nowMs + safeDt;
  const events = [];
  const nextTrespassers = { ...sys.trespassers };
  let guards = sys.guards;
  let alarmActive = sys.alarmActive;
  let alarmedBy = sys.alarmedBy;

  const presentIds = new Set();
  const newlyHostile = [];

  for (const actor of actors) {
    if (!actor || !actor.id) continue;
    if (isFriendly(sys, actor.id)) continue;

    const inside = isInsideProperty(sys, actor);
    const attacked = Boolean(attackedBy && attackedBy === actor.id);
    if (!inside && !attacked) continue;

    presentIds.add(actor.id);
    const prev = nextTrespassers[actor.id] || {
      enteredAtMs: t,
      warnedMs: 0,
      engaged: false,
      spottedByCamera: false,
    };

    const warnedMs = prev.warnedMs + safeDt;
    const wasEngaged = prev.engaged;
    let engaged = prev.engaged || attacked || warnedMs >= HOUSE_GUARD_TUNING.warningMs;
    let spottedByCamera = prev.spottedByCamera;

    if (sys.cameras && !spottedByCamera && inside) {
      spottedByCamera = true;
      events.push({ type: "camera_spot", actorId: actor.id, propertyId: sys.propertyId, atMs: t });
    }

    if (!engaged) {
      events.push({
        type: "warning",
        actorId: actor.id,
        text: HOUSE_GUARD_TUNING.warningText,
        elapsedMs: warnedMs,
        remainingMs: Math.max(0, HOUSE_GUARD_TUNING.warningMs - warnedMs),
      });
    } else if (!wasEngaged) {
      newlyHostile.push({ actorId: actor.id, x: Number(actor.x) || sys.center.x, z: Number(actor.z) || sys.center.z, attacked });
      events.push({
        type: "engage",
        actorId: actor.id,
        reason: attacked ? "attacked" : "warning_expired",
      });
    }

    nextTrespassers[actor.id] = Object.freeze({
      enteredAtMs: prev.enteredAtMs,
      warnedMs,
      engaged,
      spottedByCamera,
    });
  }

  // Clear non-engaged trespass timers for strangers who left the property
  for (const id of Object.keys(nextTrespassers)) {
    if (!presentIds.has(id) && !nextTrespassers[id].engaged) {
      delete nextTrespassers[id];
    }
  }

  // Guards spot a newly hostile target and call every living guard within alertRadius (plus outside patrols if inside)
  if (newlyHostile.length > 0) {
    const first = newlyHostile[0];
    let callerId = null;
    let bestDist = Infinity;
    for (const g of guards) {
      if (!g.alive) continue;
      const d = Math.hypot(g.x - first.x, g.z - first.z);
      if (d < bestDist) {
        bestDist = d;
        callerId = g.id;
      }
    }

    const r2 = HOUSE_GUARD_TUNING.alertRadius * HOUSE_GUARD_TUNING.alertRadius;
    const calledIds = [];
    guards = Object.freeze(
      guards.map((g) => {
        if (!g.alive) return g;
        const caller = callerId ? guards.find((c) => c.id === callerId) : null;
        const dx = caller ? g.x - caller.x : g.x - first.x;
        const dz = caller ? g.z - caller.z : g.z - first.z;
        const inCallRange = dx * dx + dz * dz <= r2;
        if (g.id === callerId || inCallRange || first.attacked) {
          if (g.id !== callerId && !g.alerted) calledIds.push(g.id);
          return Object.freeze({
            ...g,
            alerted: true,
            calledBy: g.id === callerId ? null : callerId,
            targetId: first.actorId,
          });
        }
        return g;
      })
    );

    if (callerId && calledIds.length > 0) {
      events.push({ type: "call_help", callerId, calledIds, targetId: first.actorId });
    }

    if (sys.alarmToOwner && !alarmActive) {
      alarmActive = true;
      alarmedBy = first.actorId;
      events.push({
        type: "owner_alarm",
        propertyId: sys.propertyId,
        ownerId: sys.ownerId,
        actorId: first.actorId,
        atMs: t,
      });
    }
  }

  const nextSys = Object.freeze({
    ...sys,
    guards,
    trespassers: Object.freeze(nextTrespassers),
    alarmActive,
    alarmedBy,
    nowMs: t,
  });

  return { system: nextSys, events };
}

/**
 * Applies damage to a guard. Explosives fired from outside the property line deal 25% damage (39.3 rule).
 */
export function applyGuardDamage(sys, guardId, amount, { explosive = false, fromOutside = false } = {}) {
  const raw = Number(amount);
  if (!Number.isFinite(raw) || raw <= 0) return { system: sys, applied: 0, killed: false };
  const mult = explosive && fromOutside ? HOUSE_GUARD_TUNING.outsideExplosiveMult : 1;
  const applied = Math.round(raw * mult);
  let killed = false;
  const guards = Object.freeze(
    sys.guards.map((g) => {
      if (g.id !== guardId || !g.alive) return g;
      const hp = Math.max(0, g.hp - applied);
      if (hp === 0) killed = true;
      return Object.freeze({ ...g, hp, alive: hp > 0, alerted: true });
    })
  );
  return { system: Object.freeze({ ...sys, guards }), applied, killed };
}

/**
 * Resets alerts, trespassers, alarms, and guard health (used when attackers leave for 2 minutes in 39.3).
 */
export function resetHouseGuards(sys) {
  const roster = buildGuardRoster(sys.propertyId, sys.activeLevel, {
    center: sys.center,
    propertyRadius: sys.propertyRadius,
  });
  return Object.freeze({
    ...sys,
    guards: roster.guards,
    trespassers: Object.freeze({}),
    alarmActive: false,
    alarmedBy: null,
  });
}
