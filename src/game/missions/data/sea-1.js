// Stage 41.8: Sea heist definitions (batch 1: Gull Rock Cache and Deep Ledger)
// Pure data + schema validator so stages 41.9 (sea-2.js), 41.10 (sea-3.js),
// and 41.11 (sea-kingfisher.js) can reuse validateSeaHeistDef and SEA_HEIST_DEFAULTS.
// No browser, Three.js, or DOM imports: runs in both client and headless Node/worker.
import {
  SCOUT_BONUS_RATE,
  SEA_APPROACHES,
  SEA_COOLDOWN_MS,
  SEA_ESCAPES,
} from "../sea-chain.js";
import { SOLO_FALLBACK_SPEED_MULT, TWO_PERSON_KINDS } from "../two-person.js";
import { CREW_MISSION_RULES } from "../crew-rules.js";

export const SEA_HEIST_DEFAULTS = {
  cooldownMs: SEA_COOLDOWN_MS, // 2 hours per player (41.7)
  scoutBonusPct: SCOUT_BONUS_RATE, // +10% payout bonus for scouting targets (41.7)
  minSplitPct: CREW_MISSION_RULES.minSharePct, // 15% minimum share per player (37.8)
  extraPlayerBonusPct: CREW_MISSION_RULES.extraPlayerPayoutBonus, // +25% per extra crew member (37.8)
  soloFallbackSpeedMult: SOLO_FALLBACK_SPEED_MULT, // 0.55x pace after disconnect (41.7 / 37.8)
  minPlayers: 2,
  maxPlayers: CREW_MISSION_RULES.maxCrewSize, // 4
  approaches: [...SEA_APPROACHES],
  escapes: [...SEA_ESCAPES, "jet_ski", "tender"],
  twoPersonKinds: [...TWO_PERSON_KINDS, "dual_keycard", "simultaneous_switch"],
};

const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SNAKE_RE = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;
const FORBIDDEN_BRAND_RE = new RegExp(
  "\\b(?:" +
    [
      "gta",
      "grand\\s+theft",
      "wwe",
      "rockstar",
      "cayo",
      "perico",
      "el\\s+rubio",
      "los\\s+santos",
      "san\\s+andreas",
      "vice\\s+city",
      "liberty\\s+city",
      "diamond\\s+casino",
      "merryweather",
      "securoserv",
      "lester",
      "claude",
      "anthropic",
      "openai",
      "chatgpt",
      "codex",
      "gemini",
      "google",
      "deepmind",
      "rolex",
      "patek",
      "cartier",
      "glock",
      "beretta",
      "kalashnikov",
      "zodiac",
      "yamaha",
      "caterpillar",
      "garmin",
      "tesla",
      "ferrari",
      "lamborghini",
      "porsche",
      "mercedes",
      "bmw",
      "boeing",
      "sikorsky",
    ].join("|") +
    ")\\b",
  "i"
);

const isNonEmptyStr = (v) => typeof v === "string" && v.trim().length > 0;
const isPosInt = (v) => Number.isInteger(v) && v > 0;

function collectStrings(value, out = []) {
  if (typeof value === "string") {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      collectStrings(v, out);
    }
  }
  return out;
}

/**
 * Pure schema validator for sea heist data definitions (stages 41.8-41.11).
 * Returns `{ ok: boolean, errors: string[] }`.
 */
export function validateSeaHeistDef(def) {
  const errors = [];
  if (!def || typeof def !== "object" || Array.isArray(def)) {
    return { ok: false, errors: ["definition must be a plain object"] };
  }

  if (!isNonEmptyStr(def.id) || !KEBAB_RE.test(def.id)) {
    errors.push("id must be a kebab-case string");
  }
  if (!isNonEmptyStr(def.name)) errors.push("name must be a non-empty string");
  if (!isNonEmptyStr(def.description)) errors.push("description must be a non-empty string");
  if (!isNonEmptyStr(def.island) || !KEBAB_RE.test(def.island)) {
    errors.push("island must be a kebab-case string");
  }

  if (
    !Array.isArray(def.payoutRange) ||
    def.payoutRange.length !== 2 ||
    !isPosInt(def.payoutRange[0]) ||
    !isPosInt(def.payoutRange[1]) ||
    def.payoutRange[0] >= def.payoutRange[1]
  ) {
    errors.push("payoutRange must be [min, max] positive integers with min < max");
  }

  if (def.crewOnly !== true) errors.push("crewOnly must be strictly true (sea heists forbid solo)");
  if (!Number.isInteger(def.minPlayers) || def.minPlayers < 2) {
    errors.push("minPlayers must be an integer >= 2");
  }
  if (
    !Number.isInteger(def.maxPlayers) ||
    def.maxPlayers < (def.minPlayers ?? 2) ||
    def.maxPlayers > 4
  ) {
    errors.push("maxPlayers must be an integer between minPlayers and 4");
  }
  if (def.cooldownMs !== SEA_HEIST_DEFAULTS.cooldownMs) {
    errors.push(`cooldownMs must equal ${SEA_HEIST_DEFAULTS.cooldownMs} (2 hours)`);
  }
  if (def.scoutBonusPct !== SEA_HEIST_DEFAULTS.scoutBonusPct) {
    errors.push(`scoutBonusPct must equal ${SEA_HEIST_DEFAULTS.scoutBonusPct} (10%)`);
  }
  if (def.minSplitPct !== undefined) {
    const maxMin = Number.isInteger(def.minPlayers) && def.minPlayers >= 2
      ? Math.floor(100 / def.minPlayers)
      : 50;
    if (typeof def.minSplitPct !== "number" || def.minSplitPct < 15 || def.minSplitPct > maxMin) {
      errors.push(`minSplitPct must be between 15 and ${maxMin}`);
    }
  }

  // Roles: at least 2 distinct primary roles + support roles to cover maxPlayers
  const roleIds = new Set();
  const roleLabels = new Set();
  let primaryCount = 0;
  let supportCount = 0;
  if (!Array.isArray(def.roles) || def.roles.length < 2) {
    errors.push("roles must be an array with at least 2 role objects");
  } else {
    for (const r of def.roles) {
      if (!r || typeof r !== "object") {
        errors.push("each role must be an object");
        continue;
      }
      if (!isNonEmptyStr(r.id) || !SNAKE_RE.test(r.id)) {
        errors.push(`role id "${r.id}" must be snake_case`);
      } else if (roleIds.has(r.id)) {
        errors.push(`duplicate role id "${r.id}"`);
      } else {
        roleIds.add(r.id);
      }
      if (!isNonEmptyStr(r.label)) {
        errors.push(`role "${r.id}" label must be a non-empty string`);
      } else {
        const key = r.label.trim().toLowerCase();
        if (roleLabels.has(key)) errors.push(`duplicate role label "${r.label}"`);
        roleLabels.add(key);
      }
      if (!isNonEmptyStr(r.summary)) {
        errors.push(`role "${r.id}" summary must be a non-empty string`);
      }
      if (r.slot === "primary") primaryCount++;
      else if (r.slot === "support") supportCount++;
      else errors.push(`role "${r.id}" slot must be "primary" or "support"`);
    }
    if (primaryCount < 2) errors.push("roles must include at least 2 primary roles");
    if (Number.isInteger(def.maxPlayers) && def.maxPlayers > 2 && supportCount < def.maxPlayers - 2) {
      errors.push(`roles must include at least ${def.maxPlayers - 2} support roles for maxPlayers=${def.maxPlayers}`);
    }
  }

  // Preps: 1 to 3 short missions (41.11 Kingfisher Island uses 3 preps)
  if (!Array.isArray(def.preps) || def.preps.length < 1 || def.preps.length > 3) {
    errors.push("preps must contain 1 to 3 prep mission objects");
  } else {
    const prepIds = new Set();
    for (const p of def.preps) {
      if (!p || typeof p !== "object") {
        errors.push("each prep must be an object");
        continue;
      }
      if (!isNonEmptyStr(p.id) || !SNAKE_RE.test(p.id)) {
        errors.push(`prep id "${p.id}" must be snake_case`);
      } else if (prepIds.has(p.id)) {
        errors.push(`duplicate prep id "${p.id}"`);
      } else {
        prepIds.add(p.id);
      }
      if (!isNonEmptyStr(p.name)) errors.push(`prep "${p.id}" name must be a non-empty string`);
      if (!isNonEmptyStr(p.summary)) errors.push(`prep "${p.id}" summary must be a non-empty string`);
      if (typeof p.durationMin !== "number" || p.durationMin <= 0 || p.durationMin > 30) {
        errors.push(`prep "${p.id}" durationMin must be > 0 and <= 30`);
      }
      if (typeof p.required !== "boolean") {
        errors.push(`prep "${p.id}" required must be a boolean`);
      }
    }
  }

  // Approaches
  if (!Array.isArray(def.approaches) || def.approaches.length < 2) {
    errors.push("approaches must list at least 2 approach options");
  } else {
    const seen = new Set();
    for (const a of def.approaches) {
      const id = typeof a === "string" ? a : a?.id;
      if (!SEA_HEIST_DEFAULTS.approaches.includes(id)) {
        errors.push(`unknown approach id "${id}"`);
      } else if (seen.has(id)) {
        errors.push(`duplicate approach id "${id}"`);
      } else {
        seen.add(id);
      }
      if (a && typeof a === "object" && !isNonEmptyStr(a.label)) {
        errors.push(`approach "${id}" label must be a non-empty string`);
      }
    }
  }

  // Escapes
  if (!Array.isArray(def.escapes) || def.escapes.length < 2) {
    errors.push("escapes must list at least 2 escape options");
  } else {
    const seen = new Set();
    for (const e of def.escapes) {
      const id = typeof e === "string" ? e : e?.id;
      if (!SEA_HEIST_DEFAULTS.escapes.includes(id)) {
        errors.push(`unknown escape id "${id}"`);
      } else if (seen.has(id)) {
        errors.push(`duplicate escape id "${id}"`);
      } else {
        seen.add(id);
      }
      if (e && typeof e === "object" && !isNonEmptyStr(e.label)) {
        errors.push(`escape "${id}" label must be a non-empty string`);
      }
    }
  }

  // Two-person synchronized / paired action
  const act = def.twoPersonAction;
  if (!act || typeof act !== "object") {
    errors.push("twoPersonAction must be an object");
  } else {
    if (!SEA_HEIST_DEFAULTS.twoPersonKinds.includes(act.kind)) {
      errors.push(`twoPersonAction.kind "${act.kind}" is not recognized`);
    }
    if (!isNonEmptyStr(act.label)) errors.push("twoPersonAction.label must be a non-empty string");
    if (!isNonEmptyStr(act.description)) errors.push("twoPersonAction.description must be a non-empty string");
    if (!Array.isArray(act.roles) || act.roles.length !== 2 || act.roles[0] === act.roles[1]) {
      errors.push("twoPersonAction.roles must list 2 distinct role IDs");
    } else {
      for (const rid of act.roles) {
        if (!roleIds.has(rid)) {
          errors.push(`twoPersonAction references unknown role id "${rid}"`);
        }
      }
    }
    const fb = act.disconnectFallback;
    if (!fb || typeof fb !== "object" || fb.enabled !== true) {
      errors.push("twoPersonAction.disconnectFallback.enabled must be true");
    } else {
      if (typeof fb.slowFactor !== "number" || fb.slowFactor <= 1) {
        errors.push("twoPersonAction.disconnectFallback.slowFactor must be > 1");
      }
      if (!isNonEmptyStr(fb.summary)) {
        errors.push("twoPersonAction.disconnectFallback.summary must be a non-empty string");
      }
    }
  }

  // Main prize pool
  let minMain = Infinity;
  let maxMain = 0;
  if (!Array.isArray(def.mainPrizePool) || def.mainPrizePool.length < 1) {
    errors.push("mainPrizePool must contain at least 1 prize object");
  } else {
    const prizeIds = new Set();
    for (const prize of def.mainPrizePool) {
      if (!prize || typeof prize !== "object") {
        errors.push("each mainPrizePool entry must be an object");
        continue;
      }
      if (!isNonEmptyStr(prize.id) || !SNAKE_RE.test(prize.id)) {
        errors.push(`mainPrizePool id "${prize.id}" must be snake_case`);
      } else if (prizeIds.has(prize.id)) {
        errors.push(`duplicate mainPrizePool id "${prize.id}"`);
      } else {
        prizeIds.add(prize.id);
      }
      if (!isNonEmptyStr(prize.name)) errors.push(`mainPrize "${prize.id}" name must be a non-empty string`);
      if (!isPosInt(prize.value)) {
        errors.push(`mainPrize "${prize.id}" value must be a positive integer`);
      } else {
        if (prize.value < minMain) minMain = prize.value;
        if (prize.value > maxMain) maxMain = prize.value;
        if (Array.isArray(def.payoutRange) && def.payoutRange.length === 2) {
          if (prize.value < def.payoutRange[0] || prize.value > def.payoutRange[1]) {
            errors.push(`mainPrize "${prize.id}" value ${prize.value} falls outside payoutRange`);
          }
        }
      }
      if (typeof prize.weight !== "number" || prize.weight <= 0) {
        errors.push(`mainPrize "${prize.id}" weight must be > 0`);
      }
    }
  }

  // Extra loot pool & cap
  if (!Array.isArray(def.extraLootPool) || def.extraLootPool.length < 1) {
    errors.push("extraLootPool must contain at least 1 loot object");
  } else {
    const lootIds = new Set();
    for (const item of def.extraLootPool) {
      if (!item || typeof item !== "object") {
        errors.push("each extraLootPool entry must be an object");
        continue;
      }
      if (!isNonEmptyStr(item.id) || !SNAKE_RE.test(item.id)) {
        errors.push(`extraLootPool id "${item.id}" must be snake_case`);
      } else if (lootIds.has(item.id)) {
        errors.push(`duplicate extraLootPool id "${item.id}"`);
      } else {
        lootIds.add(item.id);
      }
      if (!isNonEmptyStr(item.name)) errors.push(`extraLoot "${item.id}" name must be a non-empty string`);
      if (!isPosInt(item.value)) errors.push(`extraLoot "${item.id}" value must be a positive integer`);
      if (typeof item.weight !== "number" || item.weight <= 0) {
        errors.push(`extraLoot "${item.id}" weight must be > 0`);
      }
      if (!isPosInt(item.maxCount)) errors.push(`extraLoot "${item.id}" maxCount must be a positive integer`);
    }
  }
  if (!Number.isInteger(def.maxExtraLootValue) || def.maxExtraLootValue < 0) {
    errors.push("maxExtraLootValue must be a non-negative integer");
  }

  // Check simulated payout envelope stays inside payoutRange
  if (
    Array.isArray(def.payoutRange) &&
    def.payoutRange.length === 2 &&
    Number.isFinite(minMain) &&
    maxMain > 0 &&
    Number.isInteger(def.maxExtraLootValue) &&
    typeof def.scoutBonusPct === "number"
  ) {
    const maxPossible = Math.round((maxMain + def.maxExtraLootValue) * (1 + def.scoutBonusPct));
    if (minMain < def.payoutRange[0]) {
      errors.push(`minimum main prize ${minMain} is below payoutRange[0] ${def.payoutRange[0]}`);
    }
    if (maxPossible > def.payoutRange[1]) {
      errors.push(
        `max possible payout (${maxMain} + ${def.maxExtraLootValue}) * (1 + ${def.scoutBonusPct}) = ${maxPossible} exceeds payoutRange[1] ${def.payoutRange[1]}`
      );
    }
  }

  // Scout targets
  if (!Array.isArray(def.scoutTargets) || def.scoutTargets.length < 1) {
    errors.push("scoutTargets must contain at least 1 target object");
  } else {
    const scoutIds = new Set();
    for (const s of def.scoutTargets) {
      if (!s || typeof s !== "object") {
        errors.push("each scoutTarget must be an object");
        continue;
      }
      if (!isNonEmptyStr(s.id) || !SNAKE_RE.test(s.id)) {
        errors.push(`scoutTarget id "${s.id}" must be snake_case`);
      } else if (scoutIds.has(s.id)) {
        errors.push(`duplicate scoutTarget id "${s.id}"`);
      } else {
        scoutIds.add(s.id);
      }
      if (!isNonEmptyStr(s.label)) errors.push(`scoutTarget "${s.id}" label must be a non-empty string`);
      if (!isNonEmptyStr(s.kind)) errors.push(`scoutTarget "${s.id}" kind must be a non-empty string`);
      if (s.revealsInFinale !== true) {
        errors.push(`scoutTarget "${s.id}" revealsInFinale must be true`);
      }
    }
  }

  // Brand / IP hygiene check
  const allText = collectStrings(def).join(" ");
  const brandMatch = allText.match(FORBIDDEN_BRAND_RE);
  if (brandMatch) {
    errors.push(`forbidden brand or IP reference detected: "${brandMatch[0]}"`);
  }

  return { ok: errors.length === 0, errors };
}

export const GULL_ROCK_CACHE = {
  id: "gull-rock-cache",
  name: "Gull Rock Cache",
  stage: "41.8",
  category: "heist",
  contact: "smuggler",
  risk: "Medium",
  tags: ["Sea", "Stealth", "Armed"],
  xp: 650,
  description:
    "Smugglers stash sealed cargo inside the tidal cave beneath Gull Rock lighthouse off Lantern Point. One crew member swims the cave and hauls crates out while the partner holds the boat at the cave mouth, knocks out the guard at the lamp switch, and fends off the smugglers' skiff.",
  island: "gull-rock",
  payoutRange: [20000, 35000],
  crewOnly: true,
  minPlayers: 2,
  maxPlayers: 4,
  minSplitPct: SEA_HEIST_DEFAULTS.minSplitPct,
  cooldownMs: SEA_HEIST_DEFAULTS.cooldownMs,
  scoutBonusPct: SEA_HEIST_DEFAULTS.scoutBonusPct,
  maxExtraLootValue: 6000,
  guards: {
    baseCount: 4,
    maxCount: 6,
    patrolBoats: 1,
    heliOnAlarm: false,
    radioGuard: "lamp_switch_guard",
  },
  roles: [
    {
      id: "swimmer",
      slot: "primary",
      label: "Cave Swimmer",
      summary:
        "Swims through the submerged entry into the Gull Rock sea cave, clears the crate rack, and hauls sealed cargo back out to the waiting boat.",
      duties: [
        "Swim beneath the arch into the inner sea cave",
        "Stay dark when the lighthouse beam drops",
        "Bag primary cache crates and optional side loot",
        "Shuttle crates out to the cave-mouth pickup boat",
      ],
      recommendedLoadout: ["rebreather", "suppressed_pistol", "waterproof_pack"],
    },
    {
      id: "boat_overwatch",
      slot: "primary",
      label: "Boat Overwatch",
      summary:
        "Holds the getaway boat at the cave mouth, snipes the guard working the lighthouse lamp switch, and fights off the smugglers' patrol skiff.",
      duties: [
        "Hold station just outside the cave mouth surf",
        "Snipe the guard on the lamp switch so the cave stays dark",
        "Intercept and disable the smugglers' patrol boat",
        "Stow hauled crates and pilot the crew out",
      ],
      recommendedLoadout: ["scoped_rifle", "carbine", "repair_kit"],
    },
    {
      id: "deck_gunner",
      slot: "support",
      label: "Deck Gunner",
      summary:
        "Supports the boat overwatch player by suppressing dock guards and covering the swimmer during crate transfers.",
      duties: [
        "Guard the smugglers' dock flank during extraction",
        "Return fire on incoming skiff gunners",
        "Relay tide-window callouts to the swimmer",
      ],
      recommendedLoadout: ["smg", "med_kit"],
    },
    {
      id: "ridge_spotter",
      slot: "support",
      label: "Point Spotter",
      summary:
        "Circles at range or perches on the rock ledge to tag lamp-switch reliefs and intercept radio calls before the alarm spreads.",
      duties: [
        "Track patrol movement along the lighthouse stairs",
        "Flag the relief guard heading for the lamp switch",
        "Cover the escape run toward open water",
      ],
      recommendedLoadout: ["binoculars", "suppressed_rifle"],
    },
  ],
  preps: [
    {
      id: "tidal_dive_rig",
      name: "Tidal Dive Rig",
      summary:
        "Steal two lightweight rebreather packs and waterproof cargo slings from the harbour salvage shed.",
      durationMin: 6,
      required: true,
    },
    {
      id: "quiet_skiff_transponder",
      name: "Quiet Approach Skiff",
      summary:
        "Lift an unmarked twin-outboard skiff with a low-noise exhaust from the south marina dry dock.",
      durationMin: 7,
      required: false,
    },
  ],
  approaches: [
    {
      id: "stealth_swim",
      label: "Stealth Swim",
      description:
        "Drop anchor outside beam range at night and swim silently into the western sea-cave arch.",
      nightPreferred: true,
    },
    {
      id: "boat_assault",
      label: "Boat Assault",
      description:
        "Push straight up to the smugglers' dock behind a suppressed burst and force the cave mouth open.",
      nightPreferred: false,
    },
    {
      id: "heli_drop",
      label: "Helicopter Drop",
      description:
        "Hover south of the lighthouse cliff so the swimmer drops straight into the surf while the pilot pulls overwatch.",
      nightPreferred: false,
    },
  ],
  escapes: [
    {
      id: "escape_boat",
      label: "Open-Water Boat Run",
      description: "Break past the Lantern Point shoals in the waiting skiff and lose pursuit east.",
    },
    {
      id: "escape_heli",
      label: "Cliffline Extraction Chopper",
      description: "Climb out from the back shelf to a waiting coastal extraction helicopter.",
    },
    {
      id: "sub_dock",
      label: "Hidden Sub-Dock",
      description: "Slip beneath the headland breakwater to hand the crates off inside the quiet slipway.",
    },
  ],
  twoPersonAction: {
    kind: "drive_shoot",
    label: "Cave-Mouth Cover",
    description:
      "While the swimmer hauls crates out of the cave mouth, the boat overwatch player holds steady against the swell, snipes the guard reaching for the lighthouse lamp switch, and defends against the smugglers' boat.",
    roles: ["swimmer", "boat_overwatch"],
    syncWindowSec: 0,
    disconnectFallback: {
      enabled: true,
      slowFactor: 1.6,
      summary:
        "If a partner drops past the disconnect hold, the remaining player can moor the boat on auto-drift, shoot the lamp guard, and swim the crates out solo at a slower pace.",
    },
  },
  mainPrizePool: [
    { id: "sealed_spice_ledger", name: "Sealed Spice Manifest Crates", value: 20000, weight: 1.0 },
    { id: "amber_signal_optics", name: "Amber Signal Optics Case", value: 22000, weight: 0.9 },
    { id: "harbor_mint_dies", name: "Harbor Transit Coin Dies", value: 24000, weight: 0.7 },
    { id: "cobalt_relay_crates", name: "Cobalt Marine Relay Crates", value: 25500, weight: 0.5 },
  ],
  extraLootPool: [
    { id: "copper_ingot_crate", name: "Stamped Copper Ingot Crate", label: "Stamped Copper Ingot Crate", value: 1500, weight: 2, maxCount: 2 },
    { id: "brass_compass_case", name: "Brass Binnacle Compass Case", label: "Brass Binnacle Compass Case", value: 1000, weight: 1, maxCount: 2 },
    { id: "smuggler_bonds_roll", name: "Bearer Harbour Bonds Roll", label: "Bearer Harbour Bonds Roll", value: 500, weight: 1, maxCount: 2 },
  ],
  worldAnchors: {
    specId: "gull-rock",
    points: ["lighthouse", "lampSwitch", "caveMouth", "caveCenter", "dock", "mooringPoint"],
    lootSpots: ["cave-west", "cave-north", "cave-east"],
    guardSpawns: ["lamp-lookout", "dock-sentry", "bluff-patrol"],
    boatSpawns: ["smuggler-skiff"],
    radioDeskGuardId: "lamp-lookout",
    hasHeli: false,
  },
  scoutTargets: [
    { id: "lighthouse_lamp_switch", label: "Lighthouse Lamp Switch Box", kind: "sabotage", revealsInFinale: true },
    { id: "cave_mouth_arch", label: "Sea-Cave Swim Arch", kind: "entry", revealsInFinale: true },
    { id: "smuggler_patrol_boat", label: "Smugglers' Patrol Skiff", kind: "threat", revealsInFinale: true },
    { id: "smuggler_dock_guard", label: "Dock Relief Guard Route", kind: "guard", revealsInFinale: true },
    { id: "inner_cache_rack", label: "Inner Cave Crate Rack", kind: "loot", revealsInFinale: true },
  ],
};

export const DEEP_LEDGER = {
  id: "deep-ledger",
  name: "Deep Ledger",
  stage: "41.8",
  category: "heist",
  contact: "smuggler",
  risk: "High",
  tags: ["Sea", "Diving", "Armed"],
  xp: 900,
  description:
    "A sunken cargo vessel between Gull Rock and Coral Key still holds an armored strongroom 20 m down. One crew member dives to cut the strongroom open while oxygen drops; the partner on deck sends fresh air tanks down the winch line, fights off rival salvage divers, and winches heavy loot to the surface.",
  island: "wreck",
  payoutRange: [30000, 50000],
  crewOnly: true,
  minPlayers: 2,
  maxPlayers: 4,
  minSplitPct: SEA_HEIST_DEFAULTS.minSplitPct,
  cooldownMs: SEA_HEIST_DEFAULTS.cooldownMs,
  scoutBonusPct: SEA_HEIST_DEFAULTS.scoutBonusPct,
  maxExtraLootValue: 8000,
  guards: {
    baseCount: 6,
    maxCount: 10,
    patrolBoats: 1,
    heliOnAlarm: false,
    radioGuard: "salvage_deck_lead",
  },
  roles: [
    {
      id: "diver",
      slot: "primary",
      label: "Strongroom Diver",
      summary:
        "Descends to the wreck strongroom, cuts through the rusted hatch before oxygen runs low, catches dropped air tanks, and hooks heavy loot onto the winch cable.",
      duties: [
        "Descend 15-25 m along the bow marker to the strongroom hatch",
        "Slice the locking bolts with the underwater torch while oxygen drops",
        "Swap onto fresh air tanks lowered by the boat partner",
        "Rig heavy bullion cages to the salvage winch hook",
      ],
      recommendedLoadout: ["thermal_cutter", "dive_knife", "spear_pistol"],
    },
    {
      id: "tender",
      slot: "primary",
      label: "Surface Tender",
      summary:
        "Runs the salvage boat above the wreck: drops air tanks down the line, fends off rival salvage divers and their workboat, and winches heavy loot aboard.",
      duties: [
        "Monitor the diver's air gauge and drop replacement tanks on the line",
        "Engage rival salvage divers attempting to cut the hoist line",
        "Hold off the rival salvage boat circling the buoy line",
        "Winch heavy strongroom cages clear of the seabed onto the deck",
      ],
      recommendedLoadout: ["carbine", "shotgun", "winch_remote"],
    },
    {
      id: "escort_diver",
      slot: "support",
      label: "Escort Diver",
      summary:
        "Swims flank cover outside the strongroom breach to intercept rival divers before they reach the cutter or winch cable.",
      duties: [
        "Screen the hull breach from rival salvage divers",
        "Ferry side loot tubes up to the winch basket",
        "Assist with emergency tank transfers",
      ],
      recommendedLoadout: ["spear_pistol", "spare_tank"],
    },
    {
      id: "winch_spotter",
      slot: "support",
      label: "Winch Spotter",
      summary:
        "Covers the starboard gunwale, tracks approaching rival skiffs, and clears slack tangles so the hoist stays running under fire.",
      duties: [
        "Suppress rival deck shooters during winch lifts",
        "Tag diving bubbles surfacing near the stern",
        "Keep the escape heading clear for extraction",
      ],
      recommendedLoadout: ["scoped_rifle", "med_kit"],
    },
  ],
  preps: [
    {
      id: "underwater_torch_kit",
      name: "Thermal Cutting Kit",
      summary:
        "Recover a sealed oxy-arc torch and spare igniter rods from the dry-dock marine workshop.",
      durationMin: 7,
      required: true,
    },
    {
      id: "winch_air_rig",
      name: "Air-Line Winch Rig",
      summary:
        "Bolt a twin-drum deck winch and reserve air cylinder rack stolen from a rival salvage yard.",
      durationMin: 8,
      required: true,
    },
  ],
  approaches: [
    {
      id: "stealth_swim",
      label: "Night Drift Dive",
      description:
        "Cut engines 80 m up-current at night and let the diver drop down without lighting a surface buoy.",
      nightPreferred: true,
    },
    {
      id: "boat_assault",
      label: "Salvage Boat Assault",
      description:
        "Run directly onto the wreck buoy, scatter the rival watch boat, and lower the winch cage immediately.",
      nightPreferred: false,
    },
    {
      id: "heli_drop",
      label: "Helicopter Drop",
      description:
        "Fast-drop the diver onto the marker buoy while the surface boat slides in under rotor wash.",
      nightPreferred: false,
    },
  ],
  escapes: [
    {
      id: "escape_boat",
      label: "South-Channel Boat Run",
      description: "Secure the winch cages to the deck and sprint clear toward Coral Key's shoals.",
    },
    {
      id: "escape_heli",
      label: "Sling-Line Airlift",
      description: "Transfer the strongroom ledger case to a hovering coastal extraction chopper.",
    },
    {
      id: "sub_dock",
      label: "Hidden Sub-Dock",
      description: "Tow the weighted crate sled under the breakwater directly into the quiet slipway.",
    },
  ],
  twoPersonAction: {
    kind: "hack_defend",
    label: "Air-Line Strongroom Breach",
    description:
      "The diver must cut through the strongroom bolts while oxygen drains; the surface tender keeps air tanks flowing down the line, fights off rival salvage divers, and winches heavy loot straight off the seabed.",
    roles: ["diver", "tender"],
    syncWindowSec: 0,
    disconnectFallback: {
      enabled: true,
      slowFactor: 1.75,
      summary:
        "If a partner drops past the disconnect hold, the lone player can pre-drop a backup tank rig and operate the deck winch on timed auto-hoist at a slower pace.",
    },
  },
  mainPrizePool: [
    { id: "stamped_bullion_bars", name: "Stamped Bullion Bars", value: 30000, weight: 1.0 },
    { id: "lost_registry_chest", name: "Lost Registry Ledger Chest", value: 33000, weight: 0.9 },
    { id: "submerged_crown_bonds", name: "Submerged Sovereign Bonds", value: 35500, weight: 0.7 },
    { id: "insured_platinum_plate", name: "Insured Platinum Plate", value: 37000, weight: 0.5 },
  ],
  extraLootPool: [
    { id: "silver_ballast_bars", name: "Silver Ballast Bars", label: "Silver Ballast Bars", value: 2000, weight: 3, maxCount: 2 },
    { id: "naval_chronometer", name: "Sealed Deck Chronometer", label: "Sealed Deck Chronometer", value: 1500, weight: 1, maxCount: 1 },
    { id: "sealed_manifest_tube", name: "Watertight Manifest Tube", label: "Watertight Manifest Tube", value: 1250, weight: 1, maxCount: 2 },
  ],
  worldAnchors: {
    specId: "wreck",
    points: ["strongroomCenter", "strongroomDoor", "strongroomApproach", "airTankDrop", "surfaceBuoy", "winchPoint"],
    lootSpots: ["ledger-safe-port", "bullion-rack-port"],
    diverSpawns: ["rival-diver-a", "rival-diver-b"],
    boatSpawns: ["rival-salvage-boat"],
    hasHeli: false,
  },
  scoutTargets: [
    { id: "strongroom_hatch", label: "Strongroom Bulkhead Hatch", kind: "entry", revealsInFinale: true },
    { id: "rival_salvage_boat", label: "Rival Salvage Workboat", kind: "threat", revealsInFinale: true },
    { id: "rival_diver_line", label: "Rival Diver Descent Buoy", kind: "guard", revealsInFinale: true },
    { id: "winch_anchor_ring", label: "Deck Hoist Anchor Ring", kind: "equipment", revealsInFinale: true },
    { id: "hull_breach_locker", label: "Secondary Cargo Locker", kind: "loot", revealsInFinale: true },
  ],
};

export const SEA_HEISTS_1 = [GULL_ROCK_CACHE, DEEP_LEDGER];

export function seaHeistById(id) {
  return SEA_HEISTS_1.find((h) => h.id === id) || null;
}

/**
 * Adapts a validated sea heist definition into the config expected by
 * `createSeaHeistChain()` in `src/game/missions/sea-chain.js` (41.7).
 */
export function toSeaChainConfig(def, { token, crewIds, cooldowns = {}, now, rng } = {}) {
  const prizeValues = def.mainPrizePool.map((p) => p.value);
  return {
    heistId: def.id,
    token,
    crewIds,
    preps: def.preps.filter((p) => p.required).map((p) => ({ id: p.id, label: p.name })),
    approaches: def.approaches.map((a) => (typeof a === "string" ? a : a.id)),
    escapes: def.escapes.map((e) => (typeof e === "string" ? e : e.id)),
    mainPrizeRange: [Math.min(...prizeValues), Math.max(...prizeValues)],
    extraLootPool: def.extraLootPool.map((item) => ({
      id: item.id,
      label: item.label || item.name,
      value: item.value,
      maxCount: item.maxCount,
    })),
    cooldowns,
    now,
    rng,
  };
}
