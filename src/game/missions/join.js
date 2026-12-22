// Online plan 37.7: mission invites, gather circle, quick travel and late joining (pure stub).
// Builds alongside the live crew system (src/game/crew.js, R60); does not mutate crew state.
// When worker/missions.js (37.1) lands, the server owns the accepted roster and payout shares.

export const INVITE_CONSTANTS = Object.freeze({
  expireMs: 30000,          // 30 s invite card timeout; auto-expiry counts as decline
  gatherMs: 120000,         // 2 min gather timer to reach the start circle
  waitExtraMs: 60000,       // +1 min when leader picks "Wait 1 more minute"
  quickTravelMinDist: 400,  // must be > 400 m away to Quick travel
  startRadius: 12,          // metres from startPos to count as arrived in the start circle
  maxWaits: 3,              // "Wait 1 more minute" at most this many times (the server holds the deadline)
});

const finite = (n) => typeof n === "number" && Number.isFinite(n);

function normPos(pos) {
  if (!pos || !finite(pos.x) || !finite(pos.z)) return { x: 0, y: 0, z: 0 };
  return { x: pos.x, y: finite(pos.y) ? pos.y : 0, z: pos.z };
}

export function distXZ(a, b) {
  if (!a || !b || !finite(a.x) || !finite(a.z) || !finite(b.x) || !finite(b.z)) return Infinity;
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function cloneInvites(invites) {
  const out = {};
  for (const [id, inv] of Object.entries(invites || {})) out[id] = { ...inv };
  return out;
}

function cloneLobby(lobby, patch = {}) {
  return {
    ...lobby,
    startPos: { ...lobby.startPos },
    shareByPlayer: { ...lobby.shareByPlayer },
    invites: cloneInvites(lobby.invites),
    droppedIds: [...(lobby.droppedIds || [])],
    arrivedIds: [...(lobby.arrivedIds || [])],
    missingIds: [...(lobby.missingIds || [])],
    lateJoinedIds: [...(lobby.lateJoinedIds || [])],
    gpsTargets: [...(lobby.gpsTargets || [])],
    ...patch,
  };
}

function hasPendingInvites(invites) {
  for (const inv of Object.values(invites || {})) if (inv.status === "pending") return true;
  return false;
}

function computeRoster(lobby, invites, droppedIds) {
  const dropped = new Set(droppedIds);
  const ids = [];
  const add = (id) => { if (id && !dropped.has(id) && !ids.includes(id)) ids.push(id); };
  add(lobby.leaderId);
  for (const [id, inv] of Object.entries(invites || {})) {
    if (inv.status === "accepted") add(id);
  }
  for (const id of lobby.lateJoinedIds || []) add(id);
  return ids;
}

function applyExpiry(invites, nowMs) {
  const next = cloneInvites(invites);
  const expiredIds = [];
  for (const [id, inv] of Object.entries(next)) {
    if (inv.status === "pending" && nowMs >= inv.expiresAt) {
      next[id] = { ...inv, status: "declined", expired: true, respondedAt: inv.expiresAt, leavesCrew: false };
      expiredIds.push(id);
    }
  }
  return { invites: next, expiredIds };
}

function derivePhase(prevPhase, canLaunch, invites) {
  if (prevPhase === "launched" || prevPhase === "aborted") return prevPhase;
  if (canLaunch) return "ready";
  if (hasPendingInvites(invites)) return "inviting";
  return "gathering";
}

function evalArrival(lobby, invites, droppedIds, positions, nowMs) {
  const rosterIds = computeRoster(lobby, invites, droppedIds);
  const posMap = positions || {};
  const arrivedIds = [];
  const missingIds = [];
  for (const id of rosterIds) {
    if (distXZ(posMap[id], lobby.startPos) <= INVITE_CONSTANTS.startRadius) arrivedIds.push(id);
    else missingIds.push(id);
  }
  const pending = hasPendingInvites(invites);
  const canLaunch = rosterIds.length > 0 && missingIds.length === 0 && !pending && lobby.phase !== "aborted";
  const gatherExpired = nowMs >= lobby.gatherDeadline;
  const phase = derivePhase(lobby.phase, canLaunch, invites);
  return { arrivedIds, missingIds, canLaunch, gatherExpired, phase, gpsTargets: rosterIds };
}

export function getAcceptedIds(lobby) {
  return computeRoster(lobby, lobby.invites, lobby.droppedIds || []);
}

export function getInviteCountdownMs(lobby, playerId, nowMs) {
  const inv = lobby?.invites?.[playerId];
  if (!inv || inv.status !== "pending") return 0;
  return Math.max(0, inv.expiresAt - nowMs);
}

export function getGatherCountdownMs(lobby, nowMs) {
  if (!lobby) return 0;
  return Math.max(0, lobby.gatherDeadline - nowMs);
}

export function formatTimer(ms) {
  const sec = Math.max(0, Math.ceil((ms || 0) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s} s`;
}

export function createMissionLobby({
  missionId,
  missionName,
  leaderId,
  startPos,
  invitedIds = [],
  shareByPlayer = {},
  now = Date.now(),
}) {
  const t0 = finite(now) ? now : 0;
  const pos = normPos(startPos);
  const shares = { ...shareByPlayer };
  const invites = {};
  const seen = new Set([leaderId]);
  for (const id of invitedIds) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    invites[id] = {
      status: "pending",
      invitedAt: t0,
      expiresAt: t0 + INVITE_CONSTANTS.expireMs,
      respondedAt: null,
      expired: false,
      leavesCrew: false,
      share: shares[id] ?? null,
    };
  }
  const gpsTargets = [leaderId].filter(Boolean);
  return {
    missionId,
    missionName: missionName || missionId || "Mission",
    leaderId,
    startPos: pos,
    shareByPlayer: shares,
    createdAt: t0,
    inviteExpiresAt: t0 + INVITE_CONSTANTS.expireMs,
    gatherStartedAt: t0,
    gatherDeadline: t0 + INVITE_CONSTANTS.gatherMs,
    waitExtendedCount: 0,
    invites,
    droppedIds: [],
    arrivedIds: [],
    missingIds: [...gpsTargets],
    lateJoinedIds: [],
    gpsTargets,
    canLaunch: false,
    gatherExpired: false,
    phase: hasPendingInvites(invites) ? "inviting" : "gathering",
    firstObjectiveDone: false,
    lastAction: null,
  };
}

export function respond(lobby, playerId, accept, nowMs = Date.now()) {
  const { invites, expiredIds } = applyExpiry(lobby.invites, nowMs);
  const inv = invites[playerId];
  if (!inv) {
    const gpsTargets = computeRoster(lobby, invites, lobby.droppedIds);
    return cloneLobby(lobby, {
      invites,
      gpsTargets,
      gatherExpired: nowMs >= lobby.gatherDeadline,
      phase: derivePhase(lobby.phase, false, invites),
      lastAction: { ok: false, action: "respond", reason: "not_invited", playerId, at: nowMs, expiredIds },
    });
  }
  if (inv.expired && expiredIds.includes(playerId)) {
    const gpsTargets = computeRoster(lobby, invites, lobby.droppedIds);
    const arrivedSet = new Set((lobby.arrivedIds || []).filter((id) => gpsTargets.includes(id)));
    const arrivedIds = gpsTargets.filter((id) => arrivedSet.has(id));
    const missingIds = gpsTargets.filter((id) => !arrivedSet.has(id));
    const canLaunch = gpsTargets.length > 0 && missingIds.length === 0 && !hasPendingInvites(invites) && lobby.phase !== "aborted";
    return cloneLobby(lobby, {
      invites,
      gpsTargets,
      arrivedIds,
      missingIds,
      canLaunch,
      gatherExpired: nowMs >= lobby.gatherDeadline,
      phase: derivePhase(lobby.phase, canLaunch, invites),
      lastAction: { ok: false, action: "respond", reason: "expired", playerId, at: nowMs, expiredIds },
    });
  }
  if (inv.status !== "pending") {
    const reason = inv.expired ? "expired" : "already_responded";
    return cloneLobby(lobby, {
      invites,
      lastAction: { ok: false, action: "respond", reason, playerId, at: nowMs, expiredIds },
    });
  }
  if (lobby.phase === "launched" || lobby.phase === "aborted") {
    return cloneLobby(lobby, {
      invites,
      lastAction: { ok: false, action: "respond", reason: "invalid_state", playerId, at: nowMs, expiredIds },
    });
  }
  const accepted = Boolean(accept);
  invites[playerId] = {
    ...inv,
    status: accepted ? "accepted" : "declined",
    respondedAt: nowMs,
    expired: false,
    leavesCrew: false,
  };
  const gpsTargets = computeRoster(lobby, invites, lobby.droppedIds);
  const arrivedSet = new Set((lobby.arrivedIds || []).filter((id) => gpsTargets.includes(id)));
  const arrivedIds = gpsTargets.filter((id) => arrivedSet.has(id));
  const missingIds = gpsTargets.filter((id) => !arrivedSet.has(id));
  const pending = hasPendingInvites(invites);
  const canLaunch = gpsTargets.length > 0 && missingIds.length === 0 && !pending && lobby.phase !== "aborted";
  return cloneLobby(lobby, {
    invites,
    gpsTargets,
    arrivedIds,
    missingIds,
    gatherExpired: nowMs >= lobby.gatherDeadline,
    phase: derivePhase(lobby.phase, canLaunch, invites),
    canLaunch,
    lastAction: {
      ok: true,
      action: accepted ? "accept" : "decline",
      playerId,
      at: nowMs,
      leavesCrew: false,
      expiredIds,
    },
  });
}

export function quickTravelCheck(playerState, startPos) {
  if (!playerState || typeof playerState !== "object") {
    return { allowed: false, reason: "invalid_player", dist: Infinity };
  }
  const pos = playerState.pos || playerState;
  const dist = distXZ(pos, startPos);
  if (playerState.accepted !== true) {
    return { allowed: false, reason: "not_accepted", dist };
  }
  if (playerState.inMission) {
    return { allowed: false, reason: "in_mission", dist };
  }
  const isWanted = Boolean(playerState.wanted) || Number(playerState.wantedStars || 0) > 0;
  if (isWanted) {
    return { allowed: false, reason: "wanted", dist };
  }
  if (!(dist > INVITE_CONSTANTS.quickTravelMinDist)) {
    return { allowed: false, reason: "too_close", dist };
  }
  return { allowed: true, reason: null, dist };
}

export function canQuickTravel(playerState, startPos) {
  return quickTravelCheck(playerState, startPos).allowed;
}

export function updateArrival(lobby, positions = {}, nowMs = Date.now()) {
  const { invites, expiredIds } = applyExpiry(lobby.invites, nowMs);
  const state = evalArrival(lobby, invites, lobby.droppedIds, positions, nowMs);
  return cloneLobby(lobby, {
    invites,
    ...state,
    lastAction: expiredIds.length
      ? { ok: true, action: "expire_invites", expiredIds, at: nowMs }
      : lobby.lastAction,
  });
}

export function extendWait(lobby, leaderId, nowMs = Date.now()) {
  if (leaderId !== lobby.leaderId) {
    return cloneLobby(lobby, {
      lastAction: { ok: false, action: "extend_wait", reason: "not_leader", playerId: leaderId, at: nowMs },
    });
  }
  if (lobby.phase === "launched" || lobby.phase === "aborted") {
    return cloneLobby(lobby, {
      lastAction: { ok: false, action: "extend_wait", reason: "invalid_state", playerId: leaderId, at: nowMs },
    });
  }
  if (nowMs < lobby.gatherDeadline) {
    return cloneLobby(lobby, {
      lastAction: { ok: false, action: "extend_wait", reason: "timer_active", playerId: leaderId, at: nowMs },
    });
  }
  const nextDeadline = Math.max(lobby.gatherDeadline, nowMs) + INVITE_CONSTANTS.waitExtraMs;
  return cloneLobby(lobby, {
    gatherDeadline: nextDeadline,
    gatherExpired: false,
    waitExtendedCount: (lobby.waitExtendedCount || 0) + 1,
    lastAction: { ok: true, action: "extend_wait", playerId: leaderId, at: nowMs, gatherDeadline: nextDeadline },
  });
}

export function startWithoutMissing(lobby, leaderId, nowMs = Date.now()) {
  if (leaderId !== lobby.leaderId) {
    return cloneLobby(lobby, {
      lastAction: { ok: false, action: "start_without_missing", reason: "not_leader", playerId: leaderId, at: nowMs },
    });
  }
  if (lobby.phase === "launched" || lobby.phase === "aborted") {
    return cloneLobby(lobby, {
      lastAction: { ok: false, action: "start_without_missing", reason: "invalid_state", playerId: leaderId, at: nowMs },
    });
  }
  if (nowMs < lobby.gatherDeadline) {
    return cloneLobby(lobby, {
      lastAction: { ok: false, action: "start_without_missing", reason: "timer_active", playerId: leaderId, at: nowMs },
    });
  }
  const { invites } = applyExpiry(lobby.invites, nowMs);
  const dropped = new Set(lobby.droppedIds || []);
  const newlyDropped = [];
  for (const id of lobby.missingIds || []) {
    // Leader stays in the lobby; only missing non-leader teammates are dropped.
    if (id && id !== lobby.leaderId && !dropped.has(id)) {
      dropped.add(id);
      newlyDropped.push(id);
    }
  }
  const droppedIds = [...dropped];
  const rosterIds = computeRoster(lobby, invites, droppedIds);
  const arrivedSet = new Set(lobby.arrivedIds || []);
  const missingIds = rosterIds.filter((id) => !arrivedSet.has(id));
  const pending = hasPendingInvites(invites);
  const canLaunch = rosterIds.length > 0 && missingIds.length === 0 && !pending;
  return cloneLobby(lobby, {
    invites,
    droppedIds,
    missingIds,
    gpsTargets: rosterIds,
    canLaunch,
    gatherExpired: true,
    phase: derivePhase(lobby.phase, canLaunch, invites),
    lastAction: {
      ok: true,
      action: "start_without_missing",
      playerId: leaderId,
      dropped: newlyDropped,
      at: nowMs,
    },
  });
}

export function lateJoinCheck(lobby, playerId, { isCrewMember = false, firstObjectiveDone = false } = {}) {
  if (!lobby || !playerId) return { allowed: false, reason: "invalid_request" };
  if (lobby.phase === "aborted") return { allowed: false, reason: "mission_aborted" };
  if (firstObjectiveDone === true || lobby.firstObjectiveDone === true) {
    return { allowed: false, reason: "objective_done" };
  }
  if (!isCrewMember) return { allowed: false, reason: "not_crew" };
  return { allowed: true, reason: null };
}

export function canLateJoin(lobby, playerId, opts = {}) {
  return lateJoinCheck(lobby, playerId, opts).allowed;
}

// ---------------------------------------------------------------- 37.7 live: the gather circle from the server's roster
// crew: the server's roster [{ name, status, presence? }] (activeView in worker/missions.js); positions: { lower-case
// name: { x, z } } (yours and your friends' from the room); startPos: the job's start; startedAt: when the job was
// reserved (an invite counts as pending for its 30 s card, then it's ignored); crewMin: the job's minimum crew when
// it is crew only (else 1). The leader's game launches once canLaunch; when timeUp with someone missing it offers
// Wait 1 more minute / Start without them.
export function gatherRoster({ crew = [], positions = {}, startPos, nowMs = Date.now(), startedAt = 0, gatherUntil = null, crewMin = 1 } = {}) {
  const rows = [], accepted = [], here = [], missing = [], pending = [];
  for (const k of Array.isArray(crew) ? crew : []) {
    if (!k || typeof k.name !== "string") continue;
    const pos = positions[k.name.toLowerCase()];
    const dist = distXZ(pos, startPos);
    const inCircle = dist <= INVITE_CONSTANTS.startRadius;
    const row = { name: k.name, status: k.status, presence: k.presence || null, dist, here: false };
    if (k.status === "leader" || k.status === "accepted") {
      accepted.push(k.name);
      row.here = inCircle;
      (inCircle ? here : missing).push(k.name);
    } else if (k.status === "invited" && nowMs < startedAt + INVITE_CONSTANTS.expireMs + 5000) pending.push(k.name);
    rows.push(row);
  }
  const short = accepted.length < Math.max(1, crewMin | 0);
  const timeUp = Number.isFinite(gatherUntil) ? nowMs >= gatherUntil : false;
  return { rows, accepted, here, missing, pending, short, timeUp, leftMs: Number.isFinite(gatherUntil) ? Math.max(0, gatherUntil - nowMs) : 0,
    canLaunch: accepted.length > 0 && missing.length === 0 && pending.length === 0 && !short };
}

// where a quick-travelling player lands: around the start, a few metres out, each name on its own side
export function quickTravelSpot(startPos, name = "") {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const a = (h % 360) * Math.PI / 180, r = 4 + (h % 3);
  const s = normPos(startPos);
  return { x: s.x + Math.cos(a) * r, z: s.z + Math.sin(a) * r, heading: a + Math.PI };
}
