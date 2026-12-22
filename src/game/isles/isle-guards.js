// Online plan 41.6: Island guard AI (pure, deterministic stub).
// Zero DOM / three.js dependencies so it runs cleanly in Node and headless checks.
// Uses Drift District heading convention: heading = Math.atan2(dx, dz),
// forward vector = (Math.sin(heading), Math.cos(heading)).
// Live (41.6): guard-live.js runs one system per guarded place (Kingfisher in free roam, the sea jobs' ships and the
// island during a run) on mg-npc.js gunmen; see docs/handoff/isle-guards.md.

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
  closeMult: 1.6, // in a guard's cone: x1.6 right in front of them ...
  farMult: 0.5, // ... down to x0.5 at the edge of their view range (closer is faster)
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
    towerId: g.towerId ?? null, // a tower guard looks where its searchlight points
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
    guardId: t.guardId ?? null, // a manned light: it only spots anyone while this guard is alive
  });
}

// closer is faster: the rate multiplier for a target d metres from a guard whose view range is range
export function proximityMult(d, range) {
  const k = range > EPS ? clamp01(d / range) : 1;
  return ISLE_GUARD_TUNING.closeMult + (ISLE_GUARD_TUNING.farMult - ISLE_GUARD_TUNING.closeMult) * k;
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

function guardAlive(guards, id) {
  for (let i = 0; i < guards.length; i++) if (guards[i].id === id) return guards[i].alive;
  return false;
}
// the first active (and manned, if it has a guard) searchlight whose cone holds the point, or null
function litBy(towers, guards, blackout, tx, tz) {
  if (blackout) return null;
  for (let i = 0; i < towers.length; i++) {
    const t = towers[i];
    if (!t.searchlightOn) continue;
    if (t.guardId != null && !guardAlive(guards, t.guardId)) continue;
    if (isPointInCone(t.x, t.z, t.heading, t.range, t.coneHalfAngle, tx, tz)) return t;
  }
  return null;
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
  const towers = Object.freeze(sys.towers.map((t) => advanceTowerSweep(t, safeDt, isBlackout)));
  let guards = safeDt > 0 ? sys.guards.map((g) => advanceGuardPatrol(g, safeDt)) : sys.guards;
  if (towers.length && guards.some((g) => g.towerId != null && g.alive)) {
    guards = guards.map((g) => {
      if (g.towerId == null || !g.alive) return g;
      const t = towers.find((q) => q.id === g.towerId);
      return t && t.heading !== g.heading ? Object.freeze({ ...g, heading: t.heading }) : g;
    });
  }
  guards = Object.isFrozen(guards) ? guards : Object.freeze(guards);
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
  const lit = litBy(towers, sys.guards, isBlackout, tx, tz);
  const inSearchlight = !!lit;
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
        const near = proximityMult(Math.hypot(tx - g.x, tz - g.z), g.viewRange);
        const rate = ISLE_GUARD_TUNING.baseDetectRate * lightMult * stanceMult * searchMult * near;
        nextDetection = clamp01(g.detection + rate * safeDt);
      } else if (inSearchlight && (lit.guardId == null || lit.guardId === g.id)) {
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


// ---------------------------------------------------------------- live play (41.6, guard-live.js)
// several targets at once (a crew): each guard's meter follows the target it sees best this step.
// targets: [{ id, x, z, crouched, ignore }]; canSee(guard, target) -> false blocks a sighting (walls, height, the vault);
// autoCall false: a full meter only records who was spotted (sys.spotted), the caller decides (a warning first).
export function stepDetectionAll(sys, targets, { dt = 0, isNight = false, blackout = false, canSee = null, autoCall = true } = {}) {
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const isBlackout = Boolean(blackout);
  const towers = Object.freeze(
    sys.towers.map((t) => {
      const nextOn = isBlackout ? false : t.baseSearchlightOn;
      return t.searchlightOn === nextOn ? t : Object.freeze({ ...t, searchlightOn: nextOn });
    })
  );
  if (safeDt <= 0) return Object.freeze({ ...sys, blackout: isBlackout, towers });
  const list = (targets || []).filter((t) => t && !t.ignore);
  const lightMult = isNight ? ISLE_GUARD_TUNING.nightMult : 1;
  const lits = list.map((t) => litBy(towers, sys.guards, isBlackout, Number(t.x) || 0, Number(t.z) || 0));
  let spotted = null;
  const guards = Object.freeze(
    sys.guards.map((g) => {
      if (!g.alive) return g;
      let best = 0, who = null;
      for (let i = 0; i < list.length; i++) {
        const t = list[i], tx = Number(t.x) || 0, tz = Number(t.z) || 0, lit = lits[i];
        const stanceMult = t.crouched ? ISLE_GUARD_TUNING.crouchMult : 1;
        let rate = 0;
        if (isPointInCone(g.x, g.z, g.heading, g.viewRange, g.viewHalfAngle, tx, tz) && (!canSee || canSee(g, t))) {
          const searchMult = lit ? ISLE_GUARD_TUNING.searchlightMult : 1;
          rate = ISLE_GUARD_TUNING.baseDetectRate * lightMult * stanceMult * searchMult * proximityMult(Math.hypot(tx - g.x, tz - g.z), g.viewRange);
        } else if (lit && (lit.guardId == null || lit.guardId === g.id)) {
          rate = ISLE_GUARD_TUNING.searchlightOnlyRate * lightMult * stanceMult * ISLE_GUARD_TUNING.searchlightMult;
        }
        if (rate > best) { best = rate; who = t; }
      }
      const next = best > 0 ? clamp01(g.detection + best * safeDt) : clamp01(g.detection - ISLE_GUARD_TUNING.detectDecayRate * safeDt);
      if (next >= 1 && who && !spotted) spotted = Object.freeze({ guardId: g.id, targetId: who.id ?? null, x: Number(who.x) || 0, z: Number(who.z) || 0 });
      return next === g.detection ? g : Object.freeze({ ...g, detection: next });
    })
  );
  let nextSys = Object.freeze({ ...sys, blackout: isBlackout, guards, towers, spotted });
  if (spotted && autoCall) nextSys = startAlarmCountdown(nextSys, "spotted", spotted.guardId, spotted);
  return nextSys;
}

// the highest meter among the living guards (0..1): what the HUD shows
export function maxDetection(sys) {
  let m = 0;
  for (const g of sys.guards) if (g.alive && g.detection > m) m = g.detection;
  return m;
}

// a guard radios it in (spotted after a warning, shot at, ...): the countdown starts (once)
export function callIn(sys, sourceId = null, pos = null) {
  return startAlarmCountdown(sys, "spotted", sourceId, pos);
}

// the alarm now (a job's own alarm step, a guard's scream): reinforcements as tickAlarm gives them
export function forceAlarm(sys) {
  if (sys.alarmActive) return sys;
  const counting = sys.alarmState === "countdown" ? sys : startAlarmCountdown(sys, "forced", null, null);
  return tickAlarm(Object.freeze({ ...counting, alarmRemainingMs: 0 }), 1e-6);
}

// a guard is down (dead): the radio-desk guard's death delays the alarm
export function killGuard(sys, id) {
  const g = sys.guards.find((q) => q.id === id);
  if (!g || !g.alive) return sys;
  if (id === sys.radioDeskGuardId) return incapacitateRadioDesk(sys);
  return Object.freeze({ ...sys, guards: Object.freeze(sys.guards.map((q) => (q === g ? Object.freeze({ ...q, alive: false, detection: 0 }) : q))) });
}

// a live guard moved by something else (a fight): keep the system's copy where it is
// (waypointIdx: optional, the next point of its round; guards-net.js hands a guard over mid-round)
export function placeGuard(sys, id, x, z, heading, waypointIdx) {
  let hit = false;
  const guards = sys.guards.map((g) => {
    if (g.id !== id) return g;
    hit = true;
    const n = g.patrolPoints.length, wp = Number.isInteger(waypointIdx) && n ? ((waypointIdx % n) + n) % n : g.waypointIdx;
    return Object.freeze({ ...g, x: Number(x) || 0, z: Number(z) || 0, heading: heading === undefined ? g.heading : wrapAngle(Number(heading) || 0), waypointIdx: wp });
  });
  return hit ? Object.freeze({ ...sys, guards: Object.freeze(guards) }) : sys;
}
// the radio call's countdown as it stood in another game (guards-net.js hand-over): ms left
export function setAlarmRemaining(sys, ms) {
  if (sys.alarmState !== "countdown" || !Number.isFinite(ms)) return sys;
  return Object.freeze({ ...sys, alarmRemainingMs: Math.max(1, ms) });
}

// bodies: [{ id, x, z }]; the first living guard with one in its cone (canSee(guard, body) allowing) radios it in.
// A body is reported once (sys.reportedBodies).
export function seeBodies(sys, bodies, canSee = null) {
  const done = sys.reportedBodies || [];
  for (const b of bodies || []) {
    if (!b || done.includes(b.id)) continue;
    for (const g of sys.guards) {
      if (!g.alive) continue;
      if (!isPointInCone(g.x, g.z, g.heading, g.viewRange, g.viewHalfAngle, b.x, b.z)) continue;
      if (canSee && !canSee(g, b)) continue;
      const next = reportSuspicious(sys, "body", { x: b.x, z: b.z });
      return Object.freeze({ ...next, reportedBodies: Object.freeze([...done, b.id]), bodySeenBy: g.id });
    }
  }
  return sys;
}

// the guards relax (a trespasser who left when told): every meter down to cap at most
export function calmDown(sys, cap = 0.4) {
  if (!sys.guards.some((g) => g.detection > cap)) return sys;
  return Object.freeze({ ...sys, spotted: null, guards: Object.freeze(sys.guards.map((g) => (g.detection > cap ? Object.freeze({ ...g, detection: cap }) : g))) });
}
