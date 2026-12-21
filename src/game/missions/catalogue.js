// Online plan 37.1: the mission catalogue, shared by the game (src/game/missions/engine.js) and the server
// (worker/missions.js). Pure data and checks: no DOM, three.js or game globals, so the Worker can import it.
// The data format is described in src/game/missions/format.md. Later parts add missions as data files
// (37.3 houses, 37.4 pack 1, 37.5 existing minigames, 38 the rest) and call registerMissions() from a module both
// sides import (add that module's import at the bottom of this file so the server sees the same list).
// A data file with no imports of its own (like data/existing.js) can instead export its list: import it here and
// register it at the bottom (imports run before this file's body, so a data file can't call registerMissions itself).
import { EXISTING_MISSIONS } from "./data/existing.js";
import { ROBBERY_MISSIONS } from "./data/houses-1.js";
import { PACK1_MISSIONS } from "./data/pack1.js";
import { ROBBERIES2_MISSIONS } from "./data/robberies-2.js";
import { JOBS_MISSIONS } from "./data/jobs.js";
import { DELIVERY_MISSIONS } from "./data/delivery.js";
import { GANG_MISSIONS } from "./data/gangs.js";
import { RESCUES_MISSIONS } from "./data/rescues.js";
import { HEISTS_MISSIONS } from "./data/heists.js";
import { HOUSES2_MISSIONS } from "./data/houses-2.js";

export const RISKS = Object.freeze(["Low", "Medium", "High", "Extreme"]);
export const TAGS = Object.freeze(["Armed", "On the move", "Stealth", "Driving", "Boat", "Air"]);
export const TABS = Object.freeze(["Jobs", "Side jobs", "Contracts"]);
export const GROUPS = Object.freeze(["Heists", "Robberies", "Street jobs", "Racing", "Bounties", "Turf"]);
// 37.2: who gives the job (the characters are in contacts.js); a job may need a reputation level 1-5 with them
export const CONTACT_IDS = Object.freeze(["fixer", "broker", "exporter", "boss", "smuggler", "bondsman"]);
export const REP_MAX = 5;
// step kinds the engine knows; later parts add their own with engine.registerStepKind()
export const STEP_KINDS = new Set(["goto", "hold", "signal", "minigame"]);

export const MISSION_LIMITS = Object.freeze({
  crewMax: 4,            // PLAN.md: solo or crew up to 4
  cooldownMin: 5,        // real minutes
  cooldownMax: 60,
  holdMs: 2 * 60 * 1000, // a running mission survives a dropped leader this long after its max time
  payoutCap: 250000,     // no single mission pays more than this per crew before the crew bonus (sanity bound)
});

const ID = /^[a-z0-9][a-z0-9-]{1,39}$/;
const int = (n) => Number.isSafeInteger(n);

// problems with one mission definition ([] = fine)
export function checkMission(m) {
  const bad = [];
  if (!m || typeof m !== "object") return ["not an object"];
  if (typeof m.id !== "string" || !ID.test(m.id)) bad.push("id: 2-40 of a-z, 0-9, -");
  if (typeof m.name !== "string" || !m.name.trim() || m.name.length > 40) bad.push("name: 1-40 characters");
  if (!CONTACT_IDS.includes(m.contact)) bad.push("contact: " + CONTACT_IDS.join("/"));
  if (m.minRep !== undefined && (!int(m.minRep) || m.minRep < 1 || m.minRep > REP_MAX)) bad.push("minRep: reputation level 1-5 with the contact");
  const start = m.start;
  if (!(typeof start === "string" && start) && !(start && Array.isArray(start.at) && start.at.length === 2 && start.at.every(Number.isFinite)))
    bad.push("start: a place id or { at: [x, z], r }");
  const c = m.crew || {};
  if (!int(c.min) || !int(c.max) || c.min < 1 || c.max > MISSION_LIMITS.crewMax || c.min > c.max) bad.push("crew: { min, max } within 1-4");
  if ((m.crewOnly || m.heist) && c.min < 2) bad.push("crewOnly/heist missions need crew.min >= 2");
  if (!Array.isArray(m.steps) || !m.steps.length) bad.push("steps: at least one");
  else m.steps.forEach((s, i) => { if (!s || typeof s.kind !== "string" || !s.kind) bad.push(`steps[${i}]: needs a kind`); });
  const p = m.payout || {};
  if (!int(p.min) || !int(p.max) || p.min < 0 || p.max < p.min || p.max > MISSION_LIMITS.payoutCap) bad.push("payout: { min, max } whole dollars, min <= max");
  const l = m.limits || {};
  if (!Number.isFinite(l.minTime) || l.minTime < 0) bad.push("limits.minTime: seconds >= 0");
  if (!Number.isFinite(l.maxTime) || l.maxTime <= l.minTime || l.maxTime > 3 * 3600) bad.push("limits.maxTime: seconds, above minTime, at most 3 h");
  if (!int(l.maxLoot) || l.maxLoot < 0) bad.push("limits.maxLoot: whole dollars >= 0");
  if (!Number.isFinite(m.cooldown) || m.cooldown < MISSION_LIMITS.cooldownMin || m.cooldown > MISSION_LIMITS.cooldownMax) bad.push("cooldown: 5-60 real minutes");
  if (!RISKS.includes(m.risk)) bad.push("risk: " + RISKS.join("/"));
  if (m.tags !== undefined && (!Array.isArray(m.tags) || m.tags.some((t) => typeof t !== "string"))) bad.push("tags: a list of strings");
  if (!int(m.xp) || m.xp < 0 || m.xp > 100000) bad.push("xp: whole number 0-100000");
  if (m.bonuses !== undefined) {
    if (!m.bonuses || typeof m.bonuses !== "object") bad.push("bonuses: { flag: rate }");
    else for (const [k, v] of Object.entries(m.bonuses)) if (!Number.isFinite(v) || v < 0 || v > 1) bad.push(`bonuses.${k}: a rate 0-1`);
  }
  if (m.lootStep !== undefined && (!int(m.lootStep) || m.lootStep < 1)) bad.push("lootStep: whole dollars >= 1");
  if (m.minigame !== undefined && (typeof m.minigame !== "string" || !ID.test(m.minigame))) bad.push("minigame: an activity id");
  // 37.3: respawn (real minutes): one crew at a time and the loot comes back this long after it was taken (a house);
  // flagEvery: { flag: real minutes } the server takes that bonus flag at most once in that time per leader (night)
  if (m.respawn !== undefined && (!int(m.respawn) || m.respawn < 5 || m.respawn > 180)) bad.push("respawn: 5-180 real minutes");
  if (m.flagEvery !== undefined) {
    if (!m.flagEvery || typeof m.flagEvery !== "object") bad.push("flagEvery: { flag: minutes }");
    else for (const [k, v] of Object.entries(m.flagEvery)) if (!int(v) || v < 1 || v > 120) bad.push(`flagEvery.${k}: 1-120 real minutes`);
  }
  if (m.tab !== undefined && !TABS.includes(m.tab)) bad.push("tab: " + TABS.join("/"));
  if (m.group !== undefined && !GROUPS.includes(m.group)) bad.push("group: " + GROUPS.join("/"));
  return bad;
}

const LIST = [];
const BY_ID = new Map();

// add or replace missions (a bad one throws, so a broken data file fails its check instead of shipping)
export function registerMissions(list) {
  for (const m of [].concat(list)) {
    const bad = checkMission(m);
    if (bad.length) throw new Error(`mission ${m && m.id}: ${bad.join("; ")}`);
    const def = Object.freeze({ tags: [], tab: "Jobs", group: "Street jobs", description: "", bonuses: {}, crewOnly: false, heist: false, test: false, minRep: 1, ...m });
    const k = LIST.findIndex((x) => x.id === def.id);
    if (k >= 0) LIST[k] = def; else LIST.push(def);
    BY_ID.set(def.id, def);
  }
}
export const missionById = (id) => (typeof id === "string" && BY_ID.get(id)) || null;
export const allMissions = () => LIST.slice();
export const crewOnlyOf = (m) => !!(m && (m.crewOnly || m.heist));
// 37.5: the real job a finished minigame runs as (activity id -> mission), or null
export const missionByMinigame = (actId) => (typeof actId === "string" && LIST.find((m) => m.minigame === actId && !m.test)) || null;

// The built-in test mission: a courier run between two places that already exist (the bank and the central plaza).
// `test: true`: the live server never starts it (no money can be made from it); the checks and a dev world turn
// test missions on (worker/missions.js allowTest). Guests can run it for fun with no server call and no money.
export const TEST_MISSION = {
  id: "courier-test",
  name: "Test Courier",
  contact: "fixer",
  start: "bank",
  crew: { min: 1, max: 4 },
  steps: [
    { kind: "goto", place: "bank", text: "Pick up the package at the bank" },
    { kind: "goto", place: "manhunt", text: "Drop it at Central Plaza" },
  ],
  payout: { min: 1000, max: 4000 },
  limits: { minTime: 10, maxTime: 600, maxLoot: 3000 },
  bonuses: { onTime: 0.1 },
  cooldown: 5,
  risk: "Low",
  tags: ["On the move"],
  xp: 100,
  tab: "Side jobs",
  group: "Street jobs",
  description: "Carry a package from the bank to Central Plaza. Test job: pays only on a dev world.",
  test: true,
};
registerMissions(TEST_MISSION);

// 37.5: BOUNTY BOARD, LAST STAND and the Meridian Job as real jobs (data/existing.js)
registerMissions(EXISTING_MISSIONS);

// 37.3: the first six robbery houses (data/houses-1.js)
registerMissions(ROBBERY_MISSIONS);

// 37.4: pack 1, store holdups, assassination contracts and car export orders (data/pack1.js)
registerMissions(PACK1_MISSIONS);

// 38.1: armored trucks, the jewelry shop and the bank branch (data/robberies-2.js)
registerMissions(ROBBERIES2_MISSIONS);
// 38.5: getaway driver jobs (data/jobs.js; side jobs and races pay as prizes, not missions)
registerMissions(JOBS_MISSIONS);
// 38.2: the courier run, boat smuggling and the helicopter cargo drop (data/delivery.js)
registerMissions(DELIVERY_MISSIONS);
// 38.3: the gang boss's lab raids and turf wars (data/gangs.js)
registerMissions(GANG_MISSIONS);
// 38.4: the convoy ambush, the prison break, hostage rescues and the military base raid (data/rescues.js)
registerMissions(RESCUES_MISSIONS);
// 38.7: the reworked heists, their prep jobs and finales (data/heists.js)
registerMissions(HEISTS_MISSIONS);
// 38.6: eighteen more robbery houses, from the fixer and the broker (data/houses-2.js)
registerMissions(HOUSES2_MISSIONS);
