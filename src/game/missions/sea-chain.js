// Sea heist chain state machine (online plan 41.7, stub against a mock token).
// Pure immutable transitions for scout -> preps -> plan -> finale payout.
// Server authority: never trusts negative, NaN, or over-max browser loot values.
// Will wire into 37.1 mission engine tokens and 37.8 crew splits once live.

export const SEA_APPROACHES = Object.freeze(["stealth_swim", "boat_assault", "heli_drop"]);
export const SEA_ESCAPES = Object.freeze(["escape_boat", "escape_heli", "sub_dock"]);

/** 2-hour per-player cooldown between completions of the same sea heist. */
export const SEA_COOLDOWN_MS = 2 * 60 * 60 * 1000;

/** +10% payout bonus when the crew scouts the target with binoculars. */
export const SCOUT_BONUS_RATE = 0.10;

const MAX_CREW_SIZE = 4;

function normalizeRange(range) {
  const min = Array.isArray(range) ? range[0] : range?.min;
  const max = Array.isArray(range) ? range[1] : range?.max;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min) {
    return null;
  }
  return { min, max };
}

function clampUnit(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function normalizePreps(preps) {
  if (!Array.isArray(preps)) return [];
  const seen = new Set();
  const list = [];
  for (const item of preps) {
    const id = typeof item === "string" ? item.trim() : typeof item?.id === "string" ? item.id.trim() : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const label = typeof item === "object" && typeof item?.label === "string" ? item.label : id;
    list.push(Object.freeze({ id, label }));
  }
  return list;
}

function rollExtraLoot(pool, rng) {
  if (!Array.isArray(pool)) return Object.freeze([]);
  const out = [];
  for (let i = 0; i < pool.length; i++) {
    const item = pool[i];
    if (typeof item === "number") {
      if (!Number.isFinite(item) || item < 0) continue;
      out.push(Object.freeze({ id: `loot_${i}`, label: `loot_${i}`, value: Math.round(item), maxCount: 1 }));
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const value = Number(item.value);
    if (!Number.isFinite(value) || value < 0) continue;
    const maxCount = Number.isInteger(item.maxCount) && item.maxCount > 0 ? item.maxCount : 1;
    const chance = item.chance === undefined ? 1 : Number(item.chance);
    if (chance < 1) {
      if (!Number.isFinite(chance) || chance <= 0) continue;
      if (clampUnit(rng()) > chance) continue;
    }
    const id = typeof item.id === "string" && item.id.trim() ? item.id.trim() : `loot_${i}`;
    const label = typeof item.label === "string" && item.label.trim() ? item.label.trim() : id;
    out.push(Object.freeze({ id, label, value: Math.round(value), maxCount }));
  }
  return Object.freeze(out);
}

/**
 * Creates a new sea heist chain instance against a mission reservation token.
 *
 * Refuses missing tokens, invalid plan options, invalid prize ranges, or any
 * crew member whose cooldown expiry timestamp in `cooldowns` is still > `now`.
 *
 * @param {object} config
 * @param {string} config.heistId
 * @param {string} config.token - Server-issued (or mock stub) mission token.
 * @param {Array<string|{id: string, label?: string}>} [config.preps]
 * @param {string[]} config.crewIds
 * @param {string[]} [config.approaches]
 * @param {string[]} [config.escapes]
 * @param {[number, number]|{min: number, max: number}} config.mainPrizeRange
 * @param {Array<number|{id?: string, label?: string, value: number, maxCount?: number, chance?: number}>} [config.extraLootPool]
 * @param {Record<string, number>} [config.cooldowns] - Map of playerId -> cooldown expiry timestamp (ms).
 * @param {number} [config.now]
 * @param {() => number} [config.rng]
 */
export function createSeaHeistChain({
  heistId,
  token,
  preps = [],
  crewIds = [],
  approaches = SEA_APPROACHES,
  escapes = SEA_ESCAPES,
  mainPrizeRange,
  extraLootPool = [],
  cooldowns = {},
  now = Date.now(),
  rng = Math.random,
} = {}) {
  if (typeof heistId !== "string" || !heistId.trim()) {
    return { ok: false, error: "Missing heist id." };
  }
  if (typeof token !== "string" || !token.trim()) {
    return { ok: false, error: "Missing mission token." };
  }
  if (!Number.isFinite(now)) {
    return { ok: false, error: "Invalid timestamp." };
  }

  const crew = [];
  const seenCrew = new Set();
  if (Array.isArray(crewIds)) {
    for (const id of crewIds) {
      if (typeof id !== "string" || !id.trim() || seenCrew.has(id.trim())) continue;
      seenCrew.add(id.trim());
      crew.push(id.trim());
    }
  }
  if (crew.length === 0) {
    return { ok: false, error: "Crew must have at least one player." };
  }
  if (crew.length > MAX_CREW_SIZE) {
    return { ok: false, error: `Crew cannot exceed ${MAX_CREW_SIZE} players.` };
  }

  if (cooldowns && typeof cooldowns === "object") {
    for (const id of crew) {
      const until = cooldowns[id];
      if (Number.isFinite(until) && until > now) {
        return {
          ok: false,
          error: `Player ${id} is on cooldown.`,
          playerId: id,
          cooldownUntil: until,
          remainingMs: until - now,
        };
      }
    }
  }

  const allowedApproaches = Array.isArray(approaches) ? [...approaches] : [];
  if (!allowedApproaches.length || allowedApproaches.some((a) => !SEA_APPROACHES.includes(a))) {
    return { ok: false, error: "Invalid approach options." };
  }
  const allowedEscapes = Array.isArray(escapes) ? [...escapes] : [];
  if (!allowedEscapes.length || allowedEscapes.some((e) => !SEA_ESCAPES.includes(e))) {
    return { ok: false, error: "Invalid escape options." };
  }

  const range = normalizeRange(mainPrizeRange);
  if (!range) {
    return { ok: false, error: "Invalid main prize range." };
  }

  const normPreps = normalizePreps(preps);
  const mainPrize = Math.round(range.min + clampUnit(rng()) * (range.max - range.min));
  const extraLoot = rollExtraLoot(extraLootPool, rng);
  const maxExtraLootValue = extraLoot.reduce((sum, item) => sum + item.value * item.maxCount, 0);
  const finaleUnlocked = normPreps.length === 0;

  const chain = Object.freeze({
    heistId: heistId.trim(),
    token: token.trim(),
    crewIds: Object.freeze(crew),
    createdAtMs: now,
    preps: Object.freeze(normPreps),
    completedPreps: Object.freeze([]),
    allowedApproaches: Object.freeze(allowedApproaches),
    allowedEscapes: Object.freeze(allowedEscapes),
    mainPrizeRange: Object.freeze([range.min, range.max]),
    mainPrize,
    extraLoot,
    maxExtraLootValue,
    scouted: false,
    intelTags: Object.freeze([]),
    finaleUnlocked,
    plan: null,
    phase: finaleUnlocked ? "ready" : "prep",
  });

  return { ok: true, chain };
}

/**
 * Tags a target (guard, camera, loot) with binoculars during scouting.
 * Marks the chain as `scouted: true` (+10% finale payout bonus).
 * @param {object} chain
 * @param {string} targetId
 */
export function tagIntel(chain, targetId) {
  if (!chain || typeof chain !== "object") {
    return { ok: false, error: "Invalid chain.", chain };
  }
  if (typeof targetId !== "string" || !targetId.trim()) {
    return { ok: false, error: "Invalid intel target.", chain };
  }
  const cleanId = targetId.trim();
  const nextTags = chain.intelTags.includes(cleanId)
    ? chain.intelTags
    : Object.freeze([...chain.intelTags, cleanId]);

  const nextChain = Object.freeze({
    ...chain,
    scouted: true,
    intelTags: nextTags,
  });

  return {
    ok: true,
    chain: nextChain,
    scouted: true,
    intelTags: nextTags,
  };
}

/**
 * Marks a required prep mission as complete and unlocks the finale once all
 * required preps are finished.
 * @param {object} chain
 * @param {string} prepId
 */
export function completePrep(chain, prepId) {
  if (!chain || typeof chain !== "object") {
    return { ok: false, error: "Invalid chain.", chain };
  }
  if (typeof prepId !== "string" || !prepId.trim()) {
    return { ok: false, error: "Invalid prep id.", chain };
  }
  const cleanId = prepId.trim();
  const validIds = new Set(chain.preps.map((p) => p.id));
  if (!validIds.has(cleanId)) {
    return { ok: false, error: `Unknown prep: ${cleanId}`, chain };
  }

  const completedPreps = chain.completedPreps.includes(cleanId)
    ? chain.completedPreps
    : Object.freeze([...chain.completedPreps, cleanId]);
  const remainingPreps = chain.preps.map((p) => p.id).filter((id) => !completedPreps.includes(id));
  const finaleUnlocked = remainingPreps.length === 0;
  const phase = finaleUnlocked && chain.phase === "prep" ? "ready" : chain.phase;

  const nextChain = Object.freeze({
    ...chain,
    completedPreps,
    finaleUnlocked,
    phase,
  });

  return {
    ok: true,
    chain: nextChain,
    finaleUnlocked,
    remainingPreps,
  };
}

/**
 * Locks in the finale approach and escape once all preps are complete.
 * @param {object} chain
 * @param {{ approach?: string, escape?: string }} selection
 */
export function choosePlan(chain, { approach, escape } = {}) {
  if (!chain || typeof chain !== "object") {
    return { ok: false, error: "Invalid chain.", chain };
  }
  if (!chain.finaleUnlocked) {
    return { ok: false, error: "Complete required preps before starting finale.", chain };
  }
  if (!SEA_APPROACHES.includes(approach) || !chain.allowedApproaches.includes(approach)) {
    return { ok: false, error: `Invalid approach: ${String(approach)}`, chain };
  }
  if (!SEA_ESCAPES.includes(escape) || !chain.allowedEscapes.includes(escape)) {
    return { ok: false, error: `Invalid escape: ${String(escape)}`, chain };
  }

  const plan = Object.freeze({ approach, escape });
  const nextChain = Object.freeze({
    ...chain,
    plan,
    phase: "finale",
  });

  return {
    ok: true,
    chain: nextChain,
    plan,
  };
}

/**
 * Computes the server-clamped final crew payout before 37.8 crew splitting.
 * Negative, NaN, infinite, or non-numeric loot values clamp to 0; excess loot
 * clamps to `chain.maxExtraLootValue`. Adds `SCOUT_BONUS_RATE` (+10%) when
 * the target was scouted with binoculars.
 * @param {object} chain
 * @param {{ extraLootValue?: number }} [result]
 */
export function computeFinalPayout(chain, { extraLootValue = 0 } = {}) {
  if (!chain || typeof chain !== "object") {
    return { ok: false, error: "Invalid chain.", total: 0 };
  }
  if (!chain.finaleUnlocked) {
    return { ok: false, error: "Complete required preps before finishing finale.", total: 0 };
  }

  const numeric = typeof extraLootValue === "number" && Number.isFinite(extraLootValue);
  const rounded = numeric ? Math.round(extraLootValue) : 0;
  const clampedExtra = Math.min(chain.maxExtraLootValue, Math.max(0, rounded));
  const lootClamped = !numeric || rounded !== clampedExtra;

  const subtotal = chain.mainPrize + clampedExtra;
  const scoutBonus = chain.scouted ? Math.round(subtotal * SCOUT_BONUS_RATE) : 0;
  const total = subtotal + scoutBonus;

  return {
    ok: true,
    heistId: chain.heistId,
    token: chain.token,
    mainPrize: chain.mainPrize,
    extraLoot: clampedExtra,
    maxExtraLoot: chain.maxExtraLootValue,
    lootClamped,
    scouted: Boolean(chain.scouted),
    scoutBonusRate: chain.scouted ? SCOUT_BONUS_RATE : 0,
    scoutBonus,
    subtotal,
    total,
  };
}

/**
 * Returns per-player cooldown expiry timestamps (`finishedAtMs + SEA_COOLDOWN_MS`).
 * @param {object} chain
 * @param {number} [finishedAtMs]
 */
export function recordCooldowns(chain, finishedAtMs = Date.now()) {
  const out = {};
  for (const id of chain.crewIds) {
    out[id] = finishedAtMs + SEA_COOLDOWN_MS;
  }
  return Object.freeze(out);
}
