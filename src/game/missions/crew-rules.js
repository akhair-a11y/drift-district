// Pure, shared crew mission rules for stage 37.8 (client + worker/missions.js).
// No DOM, three.js, or runtime globals: safe to import on server and headless checks.
// Pairs with free-roam revives in src/game/crew-rescue.js (R61) and server
// reservation/payout logic in worker/missions.js (37.1).

export const CREW_MISSION_RULES = Object.freeze({
  minSharePct: 15,
  maxCrewSize: 4,
  extraPlayerPayoutBonus: 0.25,
  reviveWindowMs: 30000,
  disconnectHoldMs: 120000,
  soloFallbackSpeedMult: 0.55,
  // crew-mg (docs/handoff/crew-mg.md): a leader whose game hasn't been heard for this long (or who left the run while
  // the crew plays on) hands the lead to a member still in: the server gives that member a new mission token
  leadHandoverMs: 45000,
});

const PCT_SUM_TOLERANCE = 0.01;
const ENEMY_EXTRA_PLAYER_MULT = 0.35;
const POLICE_UNIT_EXTRA_PLAYER_MULT = 0.25;
const POLICE_SPEED_EXTRA_PLAYER_MULT = 0.15;

function normalizeIds(ids) {
  if (!Array.isArray(ids)) return null;
  const out = [];
  const seen = new Set();
  for (const raw of ids) {
    if (typeof raw !== "string") return null;
    const id = raw.trim();
    if (!id || seen.has(id)) return null;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function normalizeRoles(raw) {
  if (raw == null) return [];
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed ? [trimmed] : [];
  }
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function allocateLargestRemainder(total, ids, weights) {
  const sumWeights = weights.reduce((acc, w) => acc + w, 0);
  const shares = {};
  if (ids.length === 0) return shares;
  if (total === 0 || sumWeights <= 0) {
    for (const id of ids) shares[id] = 0;
    return shares;
  }
  const floors = [];
  const remainders = [];
  let assigned = 0;
  for (let i = 0; i < ids.length; i++) {
    const exact = (total * weights[i]) / sumWeights;
    const base = Math.floor(exact);
    floors.push(base);
    remainders.push({ i, frac: exact - base });
    assigned += base;
  }
  let left = total - assigned;
  remainders.sort((a, b) => (b.frac - a.frac) || (a.i - b.i));
  for (let k = 0; k < left; k++) {
    floors[remainders[k].i] += 1;
  }
  for (let i = 0; i < ids.length; i++) {
    shares[ids[i]] = floors[i];
  }
  return shares;
}

function roundPctsToHundred(ids, weights) {
  const sumWeights = weights.reduce((acc, w) => acc + w, 0);
  const pcts = {};
  if (ids.length === 0) return pcts;
  if (sumWeights <= 0) {
    for (const id of ids) pcts[id] = 0;
    return pcts;
  }
  // Allocate basis points (1/100 of 1%) so rounded pcts sum to exactly 100.
  const bps = allocateLargestRemainder(10000, ids, weights);
  for (const id of ids) {
    pcts[id] = bps[id] / 100;
  }
  return pcts;
}

function cloneMembers(members) {
  const out = {};
  for (const id of Object.keys(members)) {
    const m = members[id];
    out[id] = {
      ...m,
      roles: [...m.roles],
      originalRoles: [...m.originalRoles],
    };
  }
  return out;
}

function cloneState(state) {
  return {
    ...state,
    memberIds: [...state.memberIds],
    customSharesPct: state.customSharesPct ? { ...state.customSharesPct } : null,
    members: cloneMembers(state.members),
    roleHandovers: state.roleHandovers.map(h => ({ ...h })),
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Validate whether a mission may start with the requested crew configuration.
 * Every heist forces crewOnly = true. Crew-only missions refuse solo starts.
 * Crew size is capped at CREW_MISSION_RULES.maxCrewSize (4).
 */
export function validateMissionStart({ crewIds = [], crewOnly = false, isHeist = false } = {}) {
  const effectiveCrewOnly = Boolean(crewOnly || isHeist);
  const ids = normalizeIds(crewIds);
  if (!ids) {
    return {
      ok: false,
      crewOnly: effectiveCrewOnly,
      maxCrewSize: CREW_MISSION_RULES.maxCrewSize,
      error: "crewIds must be an array of unique non-empty player IDs.",
    };
  }
  if (ids.length < 1) {
    return {
      ok: false,
      crewOnly: effectiveCrewOnly,
      maxCrewSize: CREW_MISSION_RULES.maxCrewSize,
      error: "At least 1 player is required to start a mission.",
    };
  }
  if (ids.length > CREW_MISSION_RULES.maxCrewSize) {
    return {
      ok: false,
      crewOnly: effectiveCrewOnly,
      maxCrewSize: CREW_MISSION_RULES.maxCrewSize,
      error: `Crew size cannot exceed ${CREW_MISSION_RULES.maxCrewSize} players.`,
    };
  }
  if (effectiveCrewOnly && ids.length < 2) {
    return {
      ok: false,
      crewOnly: effectiveCrewOnly,
      maxCrewSize: CREW_MISSION_RULES.maxCrewSize,
      error: isHeist
        ? "Heists are crew only and require at least 2 players."
        : "Crew-only missions require at least 2 players.",
    };
  }
  return {
    ok: true,
    crewIds: ids,
    crewOnly: effectiveCrewOnly,
    crewSize: ids.length,
    maxCrewSize: CREW_MISSION_RULES.maxCrewSize,
  };
}

/**
 * Scale mission payout, enemy/guard count, and police response for crew size.
 * Payout scales +25% per extra player (1x, 1.25x, 1.5x, 1.75x), capped at 4 players.
 */
export function scaleForCrew(basePayout, baseEnemies, crewSize) {
  const rawPayout = Number(basePayout);
  const rawEnemies = Number(baseEnemies);
  const rawSize = Number(crewSize);
  const safePayout = Number.isFinite(rawPayout) && rawPayout >= 0 ? rawPayout : 0;
  const safeEnemies = Number.isFinite(rawEnemies) && rawEnemies >= 0 ? Math.floor(rawEnemies) : 0;
  const requestedSize = Number.isFinite(rawSize) ? Math.floor(rawSize) : 1;
  const effectiveCrewSize = Math.max(1, Math.min(CREW_MISSION_RULES.maxCrewSize, requestedSize));
  const extraPlayers = effectiveCrewSize - 1;

  const payoutMult = Number((1 + extraPlayers * CREW_MISSION_RULES.extraPlayerPayoutBonus).toFixed(4));
  const payout = Math.round(safePayout * payoutMult);

  const enemyMult = Number((1 + extraPlayers * ENEMY_EXTRA_PLAYER_MULT).toFixed(4));
  const enemies = safeEnemies === 0 ? 0 : Math.max(safeEnemies, Math.ceil(safeEnemies * enemyMult));

  const policeStarBonus = extraPlayers >= 3 ? 2 : extraPlayers >= 1 ? 1 : 0;
  const policeUnitMult = Number((1 + extraPlayers * POLICE_UNIT_EXTRA_PLAYER_MULT).toFixed(4));
  const reinforcementSpeedMult = Number((1 + extraPlayers * POLICE_SPEED_EXTRA_PLAYER_MULT).toFixed(4));

  return {
    crewSize: effectiveCrewSize,
    capped: requestedSize > CREW_MISSION_RULES.maxCrewSize,
    payoutMult,
    payout,
    enemyMult,
    enemies,
    guards: enemies,
    policeResponse: {
      starBonus: policeStarBonus,
      unitMult: policeUnitMult,
      reinforcementSpeedMult,
    },
  };
}

/**
 * Compute an exact integer dollar payout split across crew members.
 * Defaults to an even split (remainder dollars assigned 1 each to first members).
 * Custom splits must match memberIds exactly, use finite numbers >= 15%,
 * and sum to 100% within 0.01 tolerance.
 */
export function computePayoutSplit(totalPayout, memberIds, customSharesPct = null) {
  if (typeof totalPayout !== "number" || !Number.isFinite(totalPayout) || totalPayout < 0) {
    return { ok: false, error: "totalPayout must be a finite non-negative number." };
  }
  const total = Math.round(totalPayout);
  const ids = normalizeIds(memberIds);
  if (!ids || ids.length === 0) {
    return { ok: false, error: "memberIds must be a non-empty array of unique non-empty player IDs." };
  }

  if (customSharesPct == null) {
    const base = Math.floor(total / ids.length);
    const remainder = total - base * ids.length;
    const shares = {};
    for (let i = 0; i < ids.length; i++) {
      shares[ids[i]] = base + (i < remainder ? 1 : 0);
    }
    const pcts = roundPctsToHundred(ids, ids.map(() => 1));
    return { ok: true, shares, pcts };
  }

  if (!isPlainObject(customSharesPct)) {
    return { ok: false, error: "customSharesPct must be an object mapping member IDs to percentages." };
  }
  const keys = Object.keys(customSharesPct);
  if (keys.length !== ids.length) {
    return { ok: false, error: "Custom split must include the exact same members as the crew." };
  }
  const weights = [];
  const pcts = {};
  let sum = 0;
  for (const id of ids) {
    if (!Object.prototype.hasOwnProperty.call(customSharesPct, id)) {
      return { ok: false, error: `Custom split is missing member "${id}".` };
    }
    const pct = customSharesPct[id];
    if (typeof pct !== "number" || !Number.isFinite(pct)) {
      return { ok: false, error: `Share percentage for "${id}" must be a finite number.` };
    }
    if (pct < CREW_MISSION_RULES.minSharePct) {
      return {
        ok: false,
        error: `Share percentage for "${id}" (${pct}%) is below the ${CREW_MISSION_RULES.minSharePct}% minimum.`,
      };
    }
    weights.push(pct);
    pcts[id] = pct;
    sum += pct;
  }
  if (Math.abs(sum - 100) > PCT_SUM_TOLERANCE) {
    return { ok: false, error: `Custom split percentages must sum to 100% (got ${sum.toFixed(2)}%).` };
  }

  const shares = allocateLargestRemainder(total, ids, weights);
  return { ok: true, shares, pcts };
}

/**
 * Create the initial crew state for an active mission.
 */
export function createCrewMissionState({
  memberIds = [],
  rolesByMember = {},
  customSharesPct = null,
  twoPersonAction = false,
  now = Date.now(),
} = {}) {
  const ids = normalizeIds(memberIds);
  if (!ids || ids.length === 0) {
    throw new Error("createCrewMissionState requires a non-empty array of unique memberIds.");
  }
  if (ids.length > CREW_MISSION_RULES.maxCrewSize) {
    throw new Error(`createCrewMissionState crew size cannot exceed ${CREW_MISSION_RULES.maxCrewSize}.`);
  }
  const members = {};
  const distinctOriginalRoles = new Set();
  for (const id of ids) {
    const roles = normalizeRoles(rolesByMember?.[id]);
    for (const r of roles) distinctOriginalRoles.add(r);
    members[id] = {
      id,
      status: "active",
      eligible: true,
      roles: [...roles],
      originalRoles: [...roles],
      downedAt: null,
      reviveDeadline: null,
      revivedBy: null,
      disconnectedAt: null,
      disconnectDeadline: null,
    };
  }
  const inferredTwoPerson = Boolean(twoPersonAction || distinctOriginalRoles.size >= 2);
  return {
    memberIds: [...ids],
    startedAt: now,
    customSharesPct: isPlainObject(customSharesPct) ? { ...customSharesPct } : null,
    twoPersonAction: inferredTwoPerson,
    members,
    roleHandovers: [],
    soloFallback: false,
    speedMult: 1,
    failed: false,
    failedAt: null,
    failedReason: null,
  };
}

/**
 * Mark an eligible, active member as downed and open their 30 s revive window.
 */
export function markDowned(state, playerId, nowMs = Date.now()) {
  const next = cloneState(state);
  const member = next.members[playerId];
  if (!member || !member.eligible || member.status !== "active") {
    return next;
  }
  member.status = "downed";
  member.downedAt = nowMs;
  member.reviveDeadline = nowMs + CREW_MISSION_RULES.reviveWindowMs;
  member.revivedBy = null;
  return next;
}

/**
 * Attempt to revive a downed crew member within the 30 s window by an alive teammate.
 */
export function reviveMember(state, playerId, reviverId, nowMs = Date.now()) {
  const next = cloneState(state);
  const target = next.members[playerId];
  const reviver = next.members[reviverId];
  if (!target) {
    return { ok: false, error: `Unknown target member "${playerId}".`, state: next };
  }
  if (!target.eligible || target.status === "dropped") {
    return { ok: false, error: "Target member has left the mission.", state: next };
  }
  if (target.status === "expired") {
    return { ok: false, error: "Revive window expired.", state: next };
  }
  if (target.status !== "downed") {
    return { ok: false, error: "Target member is not downed.", state: next };
  }
  if (nowMs > target.reviveDeadline) {
    target.status = "expired";
    return { ok: false, error: "Revive window expired (30 s).", state: next };
  }
  if (!reviver || reviverId === playerId) {
    return { ok: false, error: "A living teammate must perform the revive.", state: next };
  }
  if (!reviver.eligible || reviver.status !== "active" || reviver.disconnectedAt !== null) {
    return { ok: false, error: "Reviver must be active, connected, and not downed.", state: next };
  }
  target.status = "active";
  target.downedAt = null;
  target.reviveDeadline = null;
  target.revivedBy = reviverId;
  return { ok: true, state: next };
}

/**
 * Check whether the whole active crew is downed or expired.
 * A mission never fails from a single downed member while another active crew member remains.
 */
export function checkMissionFailed(state, nowMs = Date.now()) {
  let activeCount = 0;
  let downedCount = 0;
  let expiredCount = 0;
  let droppedCount = 0;
  let eligibleCount = 0;

  for (const id of state.memberIds) {
    const member = state.members[id];
    if (!member) continue;
    if (!member.eligible || member.status === "dropped") {
      droppedCount += 1;
      continue;
    }
    eligibleCount += 1;
    if (member.status === "expired") {
      expiredCount += 1;
    } else if (member.status === "downed") {
      if (member.reviveDeadline !== null && nowMs > member.reviveDeadline) {
        expiredCount += 1;
      } else {
        downedCount += 1;
      }
    } else if (member.status === "active") {
      activeCount += 1;
    }
  }

  let reason = null;
  if (eligibleCount === 0) {
    reason = "no_eligible_crew";
  } else if (activeCount === 0) {
    reason = expiredCount > 0 && downedCount === 0 ? "all_crew_expired" : "all_crew_downed";
  }

  return {
    failed: activeCount === 0,
    reason,
    activeCount,
    downedCount,
    expiredCount,
    droppedCount,
    eligibleCount,
  };
}

/**
 * Mark a crew member as disconnected and begin their 2-minute hold window.
 */
export function markDisconnected(state, playerId, nowMs = Date.now()) {
  const next = cloneState(state);
  const member = next.members[playerId];
  if (!member || !member.eligible || member.status === "dropped") {
    return next;
  }
  if (member.disconnectedAt !== null) {
    return next;
  }
  member.disconnectedAt = nowMs;
  member.disconnectDeadline = nowMs + CREW_MISSION_RULES.disconnectHoldMs;
  return next;
}

/**
 * Reconnect a crew member inside their 2-minute hold window, preserving share and roles.
 */
export function reconnectMember(state, playerId, nowMs = Date.now()) {
  const next = cloneState(state);
  const member = next.members[playerId];
  if (!member) {
    return { ok: false, error: `Unknown member "${playerId}".`, state: next };
  }
  if (!member.eligible || member.status === "dropped") {
    return { ok: false, error: "Disconnect hold expired; member already removed.", state: next };
  }
  if (member.disconnectedAt === null) {
    return { ok: true, state: next };
  }
  if (nowMs > member.disconnectDeadline) {
    return { ok: false, error: "Disconnect hold expired (2 min).", state: next };
  }
  member.disconnectedAt = null;
  member.disconnectDeadline = null;
  return { ok: true, state: next };
}

function pickHandoverTarget(state, excludeId) {
  const candidates = [];
  for (const id of state.memberIds) {
    if (id === excludeId) continue;
    const m = state.members[id];
    if (!m || !m.eligible || m.status === "dropped") continue;
    candidates.push(m);
  }
  if (candidates.length === 0) return null;
  // Prefer connected active teammates, then fewest current roles, then crew order.
  const order = new Map(state.memberIds.map((id, i) => [id, i]));
  candidates.sort((a, b) => {
    const aConnectedActive = a.status === "active" && a.disconnectedAt === null ? 0 : 1;
    const bConnectedActive = b.status === "active" && b.disconnectedAt === null ? 0 : 1;
    if (aConnectedActive !== bConnectedActive) return aConnectedActive - bConnectedActive;
    const aActive = a.status === "active" ? 0 : 1;
    const bActive = b.status === "active" ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    if (a.roles.length !== b.roles.length) return a.roles.length - b.roles.length;
    return order.get(a.id) - order.get(b.id);
  });
  return candidates[0];
}

/**
 * Remove any members whose disconnect exceeded the 2-minute hold,
 * dropping their payout eligibility and handing their roles over to active teammates.
 * Flags soloFallback = true when only 1 player remains for a two-person action.
 */
export function pruneDisconnected(state, nowMs = Date.now()) {
  const next = cloneState(state);
  const toDrop = [];
  for (const id of next.memberIds) {
    const m = next.members[id];
    if (m && m.eligible && m.disconnectedAt !== null && nowMs > m.disconnectDeadline) {
      toDrop.push(id);
    }
  }
  if (toDrop.length === 0) return next;

  for (const id of toDrop) {
    const m = next.members[id];
    const lostRoles = [...m.roles];
    m.status = "dropped";
    m.eligible = false;
    m.roles = [];
    m.downedAt = null;
    m.reviveDeadline = null;

    const remainingEligible = next.memberIds.filter(mid => next.members[mid]?.eligible).length;
    const isSoloFallback = remainingEligible === 1 && (next.twoPersonAction || next.memberIds.length >= 2);

    for (const role of lostRoles) {
      const target = pickHandoverTarget(next, id);
      if (!target) {
        next.roleHandovers.push({ role, from: id, to: null, at: nowMs, soloFallback: false });
        continue;
      }
      if (!target.roles.includes(role)) {
        target.roles.push(role);
      }
      next.roleHandovers.push({
        role,
        from: id,
        to: target.id,
        at: nowMs,
        soloFallback: isSoloFallback,
      });
      if (isSoloFallback) {
        next.soloFallback = true;
        next.speedMult = CREW_MISSION_RULES.soloFallbackSpeedMult;
      }
    }

    if (isSoloFallback && lostRoles.length === 0) {
      next.soloFallback = true;
      next.speedMult = CREW_MISSION_RULES.soloFallbackSpeedMult;
    }
  }

  const fail = checkMissionFailed(next, nowMs);
  if (fail.failed) {
    next.failed = true;
    next.failedAt = nowMs;
    next.failedReason = fail.reason;
  }

  return next;
}

/**
 * Compute payout split across current eligible members, giving dropped members $0
 * and redistributing their share proportionally so remaining shares sum to totalPayout EXACTLY.
 */
export function computeEligiblePayoutSplit(state, totalPayout, customSharesPct = state?.customSharesPct ?? null) {
  if (typeof totalPayout !== "number" || !Number.isFinite(totalPayout) || totalPayout < 0) {
    return { ok: false, error: "totalPayout must be a finite non-negative number." };
  }
  const total = Math.round(totalPayout);
  if (customSharesPct != null) {
    const check = computePayoutSplit(total, state.memberIds, customSharesPct);
    if (!check.ok) return check;
  }

  const eligibleIds = state.memberIds.filter(id => state.members[id]?.eligible);
  const shares = {};
  const pcts = {};
  for (const id of state.memberIds) {
    shares[id] = 0;
    pcts[id] = 0;
  }
  if (eligibleIds.length === 0) {
    return { ok: true, shares, pcts, eligibleIds: [] };
  }

  const weights = eligibleIds.map(id => (customSharesPct ? customSharesPct[id] : 1));
  const activeShares = allocateLargestRemainder(total, eligibleIds, weights);
  const activePcts = roundPctsToHundred(eligibleIds, weights);
  for (const id of eligibleIds) {
    shares[id] = activeShares[id];
    pcts[id] = activePcts[id];
  }
  return { ok: true, shares, pcts, eligibleIds };
}

// ---------------------------------------------------------------- 37.7 / 37.8 live crew flow (worker/missions.js + the game)
// Presence of a crew member on a job (the crew flow, worker/missions.js `watch`): their game pings every few seconds.
// Quiet for awayMs: shown as away on the crew strip; quiet past CREW_MISSION_RULES.disconnectHoldMs: dropped (no share).
export const PRESENCE = Object.freeze({ awayMs: 12000, pingMs: 4000 });
export function presenceOf(seenMs, nowMs) {
  if (!Number.isFinite(seenMs)) return "here";   // never pinged yet: just accepted
  const gap = nowMs - seenMs;
  return gap > CREW_MISSION_RULES.disconnectHoldMs ? "gone" : gap > PRESENCE.awayMs ? "away" : "here";
}

/**
 * The pay split over the players still in a job (the server's finish, the cards' shares). `split` is the leader's
 * { name: pct } (or null). Used only when every player still in has a share of at least 15% in it; else an even split.
 * The shares are worked out proportionally over the players still in, so each keeps at least their 15% and the
 * shares sum to `total` exactly (largest remainder).
 */
export function computeLiveSplit(totalPayout, names, split = null) {
  const total = Math.max(0, Math.round(Number(totalPayout) || 0));
  const ids = normalizeIds(names) || [];
  if (!ids.length) return { ok: true, shares: {}, pcts: {}, custom: false };
  const custom = isPlainObject(split) && ids.every((id) => typeof split[id] === "number" && Number.isFinite(split[id]) && split[id] >= CREW_MISSION_RULES.minSharePct);
  const weights = ids.map((id) => (custom ? split[id] : 1));
  return { ok: true, shares: allocateLargestRemainder(total, ids, weights), pcts: roundPctsToHundred(ids, weights), custom };
}

// whole-number percentages, as even as they go, summing to 100 (34/33/33)
export function evenSplit(names) {
  const ids = normalizeIds(names) || [];
  if (!ids.length) return {};
  return allocateLargestRemainder(100, ids, ids.map(() => 1));
}

/**
 * The leader's +/- on one player's share (whole percent): `delta` moves to (or from) `name`, taken from (or given to)
 * the others in turn, never under 15% for anyone; the sum stays 100. Returns the new split (the old one when no room).
 */
export function adjustSplit(split, names, name, delta) {
  const ids = normalizeIds(names) || [];
  const min = CREW_MISSION_RULES.minSharePct;
  const base = isPlainObject(split) && ids.every((id) => Number.isFinite(split[id])) ? split : evenSplit(ids);
  const out = Object.fromEntries(ids.map((id) => [id, Math.round(base[id])]));
  if (!ids.includes(name) || ids.length < 2 || !Number.isFinite(delta) || !delta) return out;
  let left = Math.round(Math.abs(delta));
  const others = ids.filter((id) => id !== name);
  if (delta > 0) {
    for (let guard = 0; left > 0 && guard < 400; guard++) {
      const giver = others.filter((id) => out[id] > min).sort((a, b) => out[b] - out[a])[0];
      if (!giver) break;
      out[giver]--; out[name]++; left--;
    }
  } else {
    for (let guard = 0; left > 0 && out[name] > min && guard < 400; guard++) {
      const taker = others.slice().sort((a, b) => out[a] - out[b])[0];
      out[taker]++; out[name]--; left--;
    }
  }
  return out;
}
