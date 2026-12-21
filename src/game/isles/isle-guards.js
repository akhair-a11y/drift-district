// Online plan 41.6: Island guard AI (pure, deterministic stub).
// Zero DOM / three.js dependencies so it runs cleanly in Node and headless checks.
// Uses Drift District heading convention: heading = Math.atan2(dx, dz),
// forward vector = (Math.sin(heading), Math.cos(heading)).
// Wired into 39.1 house guards and mg-npc.js once 39.1 lands (see docs/handoff/isle-guards.md).

export const ISLE_GUARD_TUNING = Object.freeze({
  baseDetectRate: 0.5, // detection units per second (day, standing, inside guard cone)
  crouchMult: 0.5, // < 1: crouching slows detection
  nightMult: 0.55, // < 1: dim/night lighting slows detection
  searchlightMult: 1.8, // > 1: active searchlight cone speeds detection
  searchlightOnlyRate: 0.45, // base detection rate when lit by an active tower cone alone
  detectDecayRate: 0.2, // detection units lost per second when unseen
  patrolSpeed: 2.2, // m/s default guard patrol speed
  towerSweepSpeed: 0.55, // rad/s default searchlight sweep angular speed
  alarmDelayMs: 5000, // base radio call -> alarm countdown duration
  mastCutDelayBonusMs: 6000, // added when radio mast is disabled/cut
  radioDeskDownDelayBonusMs: 4000, // added when radio-desk guard is incapacitated
  patrolBoatCount: 2, // patrol boats summoned when island alarm fires
  kingfisherHeliEnabled: true, // helicopter spawns only on islands with hasHeli: true
});

const SUSPICIOUS_KINDS = new Set(["body", "cut_fence"]);
const TWO_PI = Math.PI * 2;
const EPS = 1e-9;

function wrapAngle(a) {
  let r = (a + Math.PI) % TWO_PI;
  if (r < 0) r += TWO_PI;
  return r - Math.PI;
}

function angleDiff(a, b) {
  return Math.abs(wrapAngle(a - b));
}

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function freezePoint(p) {
  return Object.freeze({ x: Number(p.x) || 0, z: Number(p.z) || 0 });
}

function normalizeGuard(g) {
  const patrolPoints = Object.freeze((g.patrolPoints || []).map(freezePoint));
  const first = patrolPoints[0] || { x: 0, z: 0 };
  const x = g.x !== undefined ? Number(g.x) : first.x;
  const z = g.z !== undefined ? Number(g.z) : first.z;
  const waypointIdx =
    g.waypointIdx !== undefined && patrolPoints.length > 0
      ? ((Math.trunc(g.waypointIdx) % patrolPoints.length) + patrolPoints.length) % patrolPoints.length
      : patrolPoints.length > 1
        ? 1
        : 0;
  return Object.freeze({
    id: g.id,
    patrolPoints,
    waypointIdx,
    x,
    z,
    heading: wrapAngle(Number(g.heading) || 0),
    viewRange: Math.max(0, Number(g.viewRange ?? 20)),
    viewHalfAngle: Math.max(0, Number(g.viewHalfAngle ?? Math.PI / 6)),
    speed: Math.max(0, Number(g.speed ?? ISLE_GUARD_TUNING.patrolSpeed)),
    alive: g.alive !== false,
    detection: clamp01(Number(g.detection) || 0),
  });
}

function normalizeTower(t) {
  const baseHeading = wrapAngle(Number(t.baseHeading ?? t.heading ?? 0));
  const baseSearchlightOn = t.baseSearchlightOn !== undefined ? Boolean(t.baseSearchlightOn) : t.searchlightOn !== false;
  return Object.freeze({
    id: t.id,
    x: Number(t.x) || 0,
    z: Number(t.z) || 0,
    baseHeading,
    heading: wrapAngle(Number(t.heading ?? baseHeading)),
    sweepHalfAngle: Math.max(0, Number(t.sweepHalfAngle ?? Math.PI / 4)),
    sweepPhase: Number(t.sweepPhase ?? 0),
    sweepSpeed: Math.max(0, Number(t.sweepSpeed ?? ISLE_GUARD_TUNING.towerSweepSpeed)),
    range: Math.max(0, Number(t.range ?? 35)),
    coneHalfAngle: Math.max(0, Number(t.coneHalfAngle ?? Math.PI / 10)),
    baseSearchlightOn,
    searchlightOn: t.searchlightOn !== false,
  });
}

export function isPointInCone(originX, originZ, heading, range, halfAngle, targetX, targetZ) {
  const dx = targetX - originX;
  const dz = targetZ - originZ;
  const dist = Math.hypot(dx, dz);
  if (dist > range + EPS) return false;
  if (dist <= EPS) return true;
  const bearing = Math.atan2(dx, dz);
  return angleDiff(bearing, heading) <= halfAngle + EPS;
}

export function computeAlarmDelayMs({ radioMastIntact = true, radioDeskIntact = true } = {}) {
  let delay = ISLE_GUARD_TUNING.alarmDelayMs;
  if (!radioMastIntact) delay += ISLE_GUARD_TUNING.mastCutDelayBonusMs;
  if (!radioDeskIntact) delay += ISLE_GUARD_TUNING.radioDeskDownDelayBonusMs;
  return delay;
}

function startAlarmCountdown(sys, kind, sourceId, pos) {
  if (sys.alarmState !== "idle") return sys;
  const delayMs = computeAlarmDelayMs(sys);
  return Object.freeze({
    ...sys,
    alarmState: "countdown",
    alarmDelayTotalMs: delayMs,
    alarmRemainingMs: delayMs,
    radioCall: Object.freeze({
      kind,
      sourceId: sourceId ?? null,
      pos: pos ? freezePoint(pos) : null,
      triggeredAtMs: sys.elapsedMs,
    }),
  });
}

function advanceGuardPatrol(g, dt) {
  if (!g.alive || g.patrolPoints.length === 0 || g.speed <= 0) return g;
  const pts = g.patrolPoints;
  let { x, z, heading, waypointIdx } = g;
  let remaining = g.speed * dt;
  let guardSteps = 0;

  while (remaining > EPS && guardSteps <= pts.length + 1) {
    const wp = pts[waypointIdx];
    const dx = wp.x - x;
    const dz = wp.z - z;
    const dist = Math.hypot(dx, dz);
    if (dist <= EPS) {
      if (pts.length === 1) break;
      waypointIdx = (waypointIdx + 1) % pts.length;
      guardSteps++;
      continue;
    }
    heading = Math.atan2(dx, dz);
    if (remaining >= dist) {
      x = wp.x;
      z = wp.z;
      remaining -= dist;
      if (pts.length === 1) break;
      waypointIdx = (waypointIdx + 1) % pts.length;
      guardSteps++;
    } else {
      const ratio = remaining / dist;
      x += dx * ratio;
      z += dz * ratio;
      remaining = 0;
    }
  }

  return Object.freeze({ ...g, x, z, heading: wrapAngle(heading), waypointIdx });
}

function advanceTowerSweep(t, dt, blackout) {
  if (blackout || !t.baseSearchlightOn) {
    return t.searchlightOn ? Object.freeze({ ...t, searchlightOn: false }) : t;
  }
  const searchlightOn = true;
  if (t.sweepHalfAngle <= 0 || t.sweepSpeed <= 0) {
    return t.searchlightOn === searchlightOn ? t : Object.freeze({ ...t, searchlightOn });
  }
  const sweepPhase = t.sweepPhase + t.sweepSpeed * dt;
  const heading = wrapAngle(t.baseHeading + Math.sin(sweepPhase) * t.sweepHalfAngle);
  return Object.freeze({ ...t, searchlightOn, sweepPhase, heading });
}

function isInActiveSearchlight(towers, blackout, tx, tz) {
  if (blackout) return false;
  for (let i = 0; i < towers.length; i++) {
    const t = towers[i];
    if (!t.searchlightOn) continue;
    if (isPointInCone(t.x, t.z, t.heading, t.range, t.coneHalfAngle, tx, tz)) return true;
  }
  return false;
}

export function createIsleGuardSystem({
  islandId,
  guards = [],
  towers = [],
  hasHeli = false,
  radioDeskGuardId = null,
  radioMastIntact = true,
} = {}) {
  const normGuards = Object.freeze(guards.map(normalizeGuard));
  const normTowers = Object.freeze(towers.map(normalizeTower));
  const deskGuard = radioDeskGuardId != null ? normGuards.find((g) => g.id === radioDeskGuardId) : null;
  const radioDeskIntact = deskGuard ? deskGuard.alive : true;

  return Object.freeze({
    islandId: String(islandId ?? "island"),
    hasHeli: Boolean(hasHeli),
    radioDeskGuardId: radioDeskGuardId ?? null,
    radioMastIntact: Boolean(radioMastIntact),
    radioDeskIntact,
    blackout: false,
    elapsedMs: 0,
    guards: normGuards,
    towers: normTowers,
    alarmState: "idle",
    alarmActive: false,
    alarmDelayTotalMs: 0,
    alarmRemainingMs: 0,
    radioCall: null,
    suspiciousEvents: Object.freeze([]),
    reinforcements: Object.freeze({ patrolBoats: 0, helicopter: false }),
  });
}

export function stepPatrol(sys, dt, { blackout = sys.blackout } = {}) {
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const isBlackout = Boolean(blackout);
  const guards = safeDt > 0 ? Object.freeze(sys.guards.map((g) => advanceGuardPatrol(g, safeDt))) : sys.guards;
  const towers = Object.freeze(sys.towers.map((t) => advanceTowerSweep(t, safeDt, isBlackout)));
  return Object.freeze({
    ...sys,
    blackout: isBlackout,
    guards,
    towers,
  });
}

export function stepDetection(
  sys,
  target,
  { dt = 0, isNight = false, crouched = false, blackout = false } = {}
) {
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const isBlackout = Boolean(blackout);
  const towers = Object.freeze(
    sys.towers.map((t) => {
      const nextOn = isBlackout ? false : t.baseSearchlightOn;
      return t.searchlightOn === nextOn ? t : Object.freeze({ ...t, searchlightOn: nextOn });
    })
  );

  if (safeDt <= 0 || !target) {
    return Object.freeze({ ...sys, blackout: isBlackout, towers });
  }

  const tx = Number(target.x) || 0;
  const tz = Number(target.z) || 0;
  const inSearchlight = isInActiveSearchlight(towers, isBlackout, tx, tz);
  const lightMult = isNight ? ISLE_GUARD_TUNING.nightMult : 1;
  const stanceMult = crouched ? ISLE_GUARD_TUNING.crouchMult : 1;

  let triggeredGuardId = null;
  const guards = Object.freeze(
    sys.guards.map((g) => {
      if (!g.alive) return g;
      const inGuardCone = isPointInCone(g.x, g.z, g.heading, g.viewRange, g.viewHalfAngle, tx, tz);
      let nextDetection;
      if (inGuardCone) {
        const searchMult = inSearchlight ? ISLE_GUARD_TUNING.searchlightMult : 1;
        const rate = ISLE_GUARD_TUNING.baseDetectRate * lightMult * stanceMult * searchMult;
        nextDetection = clamp01(g.detection + rate * safeDt);
      } else if (inSearchlight) {
        const rate = ISLE_GUARD_TUNING.searchlightOnlyRate * lightMult * stanceMult * ISLE_GUARD_TUNING.searchlightMult;
        nextDetection = clamp01(g.detection + rate * safeDt);
      } else {
        nextDetection = clamp01(g.detection - ISLE_GUARD_TUNING.detectDecayRate * safeDt);
      }

      if (nextDetection >= 1 && triggeredGuardId === null) triggeredGuardId = g.id;
      return nextDetection === g.detection ? g : Object.freeze({ ...g, detection: nextDetection });
    })
  );

  let nextSys = Object.freeze({
    ...sys,
    blackout: isBlackout,
    guards,
    towers,
  });

  if (triggeredGuardId !== null) {
    nextSys = startAlarmCountdown(nextSys, "spotted", triggeredGuardId, { x: tx, z: tz });
  }
  return nextSys;
}

export function reportSuspicious(sys, kind, pos = null) {
  if (!SUSPICIOUS_KINDS.has(kind)) {
    throw new RangeError(`Unknown suspicious kind: ${String(kind)}`);
  }
  const event = Object.freeze({
    kind,
    pos: pos ? freezePoint(pos) : null,
    reportedAtMs: sys.elapsedMs,
  });
  const suspiciousEvents = Object.freeze([...sys.suspiciousEvents, event]);
  const nextSys = Object.freeze({ ...sys, suspiciousEvents });
  return startAlarmCountdown(nextSys, kind, null, pos);
}

export function disableRadioMast(sys) {
  if (!sys.radioMastIntact) return sys;
  const bonus = sys.alarmState === "countdown" ? ISLE_GUARD_TUNING.mastCutDelayBonusMs : 0;
  return Object.freeze({
    ...sys,
    radioMastIntact: false,
    alarmDelayTotalMs: sys.alarmDelayTotalMs + bonus,
    alarmRemainingMs: sys.alarmRemainingMs + bonus,
  });
}

export function incapacitateRadioDesk(sys) {
  if (!sys.radioDeskIntact) return sys;
  const guards =
    sys.radioDeskGuardId != null
      ? Object.freeze(
          sys.guards.map((g) => (g.id === sys.radioDeskGuardId && g.alive ? Object.freeze({ ...g, alive: false }) : g))
        )
      : sys.guards;
  const bonus = sys.alarmState === "countdown" ? ISLE_GUARD_TUNING.radioDeskDownDelayBonusMs : 0;
  return Object.freeze({
    ...sys,
    guards,
    radioDeskIntact: false,
    alarmDelayTotalMs: sys.alarmDelayTotalMs + bonus,
    alarmRemainingMs: sys.alarmRemainingMs + bonus,
  });
}

export function tickAlarm(sys, dt) {
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const dtMs = safeDt * 1000;
  const elapsedMs = sys.elapsedMs + dtMs;

  if (sys.alarmState !== "countdown") {
    return safeDt > 0 ? Object.freeze({ ...sys, elapsedMs }) : sys;
  }

  const remainingMs = Math.max(0, sys.alarmRemainingMs - dtMs);
  if (remainingMs <= EPS) {
    return Object.freeze({
      ...sys,
      elapsedMs,
      alarmState: "active",
      alarmActive: true,
      alarmRemainingMs: 0,
      reinforcements: Object.freeze({
        patrolBoats: ISLE_GUARD_TUNING.patrolBoatCount,
        helicopter: Boolean(sys.hasHeli && ISLE_GUARD_TUNING.kingfisherHeliEnabled),
      }),
    });
  }

  return Object.freeze({
    ...sys,
    elapsedMs,
    alarmRemainingMs: remainingMs,
  });
}
