// Two-person action state machine for sea heists (online plan 41.7).
// Pure immutable transitions: returns a new frozen action object on every step.
// Supports paired roles (two distinct players when connected) and a slower
// single-player fallback after a teammate disconnects (stage 37.8).

export const TWO_PERSON_KINDS = Object.freeze(["keycards", "hack_defend", "drive_shoot"]);
export const SUPPORT_ROLES = Object.freeze(["lookout", "heavy_support"]);

/** Maximum time between two keycard turns when both players are connected. */
export const SYNC_WINDOW_MS = 1000;

/** Action pace multiplier when one player covers both halves after a disconnect. */
export const SOLO_FALLBACK_SPEED_MULT = 0.55;

/** Relaxed keycard timing window used only during the disconnect fallback. */
export const SOLO_FALLBACK_SYNC_WINDOW_MS = 15000;

function normalizeSide(action, side) {
  if (side === "a" || side === "A" || side === action.roleA) return "a";
  if (side === "b" || side === "B" || side === action.roleB) return "b";
  return null;
}

/**
 * Creates a new two-person action state.
 * @param {"keycards"|"hack_defend"|"drive_shoot"} kind
 * @param {{ roleA?: string, roleB?: string }} [roles]
 */
export function createTwoPersonAction(kind, { roleA = "a", roleB = "b" } = {}) {
  if (!TWO_PERSON_KINDS.includes(kind)) {
    throw new Error(`Unknown two-person action kind: ${String(kind)}`);
  }
  const cleanA = typeof roleA === "string" && roleA.trim() ? roleA.trim() : "a";
  const cleanB = typeof roleB === "string" && roleB.trim() ? roleB.trim() : "b";
  return Object.freeze({
    kind,
    roleA: cleanA,
    roleB: cleanB,
    sides: Object.freeze({ a: null, b: null }),
    completed: false,
    completedAtMs: null,
    speedMult: 1,
    usedFallback: false,
  });
}

/**
 * Resets a two-person action to its uncompleted initial state.
 * @param {object} action
 */
export function resetTwoPersonAction(action) {
  return createTwoPersonAction(action.kind, { roleA: action.roleA, roleB: action.roleB });
}

/**
 * Attempts to trigger one half of a two-person action.
 *
 * When both teammates are connected (`disconnectedFallback: false`), the two
 * halves must be performed by distinct players. For `"keycards"`, both turns
 * must occur within `SYNC_WINDOW_MS` (1000 ms), otherwise stale state resets.
 *
 * When a teammate has disconnected (`disconnectedFallback: true`), one player
 * may perform both halves at `SOLO_FALLBACK_SPEED_MULT` (0.55) with a relaxed
 * timing window (`SOLO_FALLBACK_SYNC_WINDOW_MS`).
 *
 * @param {object} action
 * @param {string} playerId
 * @param {string} side - `"a"`, `"b"`, or the configured `roleA` / `roleB`.
 * @param {number} nowMs
 * @param {{ disconnectedFallback?: boolean }} [opts]
 */
export function triggerHalf(action, playerId, side, nowMs, { disconnectedFallback = false } = {}) {
  if (!action || !TWO_PERSON_KINDS.includes(action.kind)) {
    return { ok: false, error: "Invalid two-person action.", action };
  }
  if (typeof playerId !== "string" || !playerId.trim()) {
    return { ok: false, error: "Missing player id.", action };
  }
  if (!Number.isFinite(nowMs)) {
    return { ok: false, error: "Invalid timestamp.", action };
  }
  if (action.completed) {
    return { ok: false, error: "Action already completed.", action };
  }

  const slot = normalizeSide(action, side);
  if (!slot) {
    return { ok: false, error: "Invalid action side.", action };
  }

  const otherSlot = slot === "a" ? "b" : "a";
  const other = action.sides[otherSlot];
  const fallback = Boolean(disconnectedFallback);

  if (!fallback && other && other.playerId === playerId) {
    return { ok: false, error: "Needs a second player.", action };
  }

  const usedFallback = Boolean(action.usedFallback || fallback);
  const speedMult = usedFallback ? SOLO_FALLBACK_SPEED_MULT : 1;

  if (action.kind === "keycards" && other) {
    const windowMs = fallback ? SOLO_FALLBACK_SYNC_WINDOW_MS : SYNC_WINDOW_MS;
    const deltaMs = Math.abs(nowMs - other.atMs);
    if (deltaMs > windowMs) {
      const resetAction = Object.freeze({
        ...action,
        sides: Object.freeze({ a: null, b: null }),
        completed: false,
        completedAtMs: null,
        speedMult,
        usedFallback,
      });
      return {
        ok: false,
        error: "Out of sync",
        reset: true,
        deltaMs,
        action: resetAction,
      };
    }
  }

  const press = Object.freeze({
    playerId: playerId.trim(),
    atMs: nowMs,
    fallback,
  });
  const sides = Object.freeze({
    ...action.sides,
    [slot]: press,
  });
  const completed = Boolean(sides.a && sides.b);
  const nextAction = Object.freeze({
    ...action,
    sides,
    completed,
    completedAtMs: completed ? nowMs : null,
    speedMult,
    usedFallback,
  });

  return {
    ok: true,
    action: nextAction,
    completed,
    speedMult,
    usedFallback,
  };
}

/**
 * Returns the support role for extra crew members (3-4 player crews).
 * Uses 0-based crew index: 0 and 1 are primary roles (`null`), 2 is `"lookout"`,
 * 3 is `"heavy_support"`.
 * @param {number} playerIndex
 * @returns {"lookout"|"heavy_support"|null}
 */
export function supportRoleFor(playerIndex) {
  if (!Number.isInteger(playerIndex)) return null;
  if (playerIndex === 2) return SUPPORT_ROLES[0];
  if (playerIndex === 3) return SUPPORT_ROLES[1];
  return null;
}
