// Online plan 38.6 (co-op R76): daily challenges and the street events' pay table (PLAN.md "Missions": "daily
// challenges", "random street events"). Pure data and maths, shared by the game (the job board's "Today" list, the
// street events in street-events.js) and the server (worker/missions.js picks, counts and pays the dailies;
// worker/prizes.js pays the street events), so no DOM, three.js or game globals here.
//
// Daily challenges
//  - Three a day per player, $2,000-$5,000 each, picked by the server from DAILY below: a seeded shuffle of the
//    player's account id and the day, so the set is the same all day and new after midnight Arizona time (UTC-7, no
//    daylight saving). Only challenges the player can do are picked: one whose jobs need reputation counts the
//    player's reputation as it stood at the day's start (so the set doesn't change while the day goes on); at most
//    one per family (no three house jobs on one day).
//  - Progress is counted on the server, from what it already records: missions finished and paid that day (the
//    `missions` table: the job, its checked loot and flags, the crew that was in it; cheated runs never count) and
//    prizes paid that day (the ledger: side jobs, street races against the AI, a race pot won, street events). The
//    browser never sends a number for it.
//  - Paid once when complete: wallets().change(uid, reward, "mission", "daily:<day>:<challenge id>") (the ledger's
//    unique source makes a second payment impossible), when the server next looks (a finished job pays its crew's
//    dailies at once; a prize's daily pays on the next status, which the game asks for right after the prize).
//  - Guests: none (no API call).
//
// Street events: one prize kind per event kind ("ev-<kind>"), the amount fixed here, all in one prize group so a
// player is paid for one event at most every couple of minutes (worker/prizes.js: once per run id, the group's gap,
// the 24-hour prize cap). See street-events.js for the events themselves.
import { allMissions, missionById } from "./catalogue.js";
import { minRepOf } from "./contacts.js";
import { HOUSES } from "./data/houses-1.js";
import { HOUSES_2 } from "./data/houses-2.js";

// ---------------------------------------------------------------- the Arizona day (UTC-7 all year)
export const AZ_OFFSET_MS = -7 * 3600000;
const DAY_MS = 86400000;
// the day a server time (ms) falls in, Arizona time: "2026-12-21"
export function dailyDay(ms) { return new Date(Math.floor((ms + AZ_OFFSET_MS) / DAY_MS) * DAY_MS).toISOString().slice(0, 10); }
// that day's start (Arizona midnight) and the next reset, as server times (ms)
export function dayStartMs(ms) { return Math.floor((ms + AZ_OFFSET_MS) / DAY_MS) * DAY_MS - AZ_OFFSET_MS; }
export const nextResetMs = (ms) => dayStartMs(ms) + DAY_MS;

// ---------------------------------------------------------------- the challenges
export const DAILY_COUNT = 3;
export const DAILY_PAY = Object.freeze([2000, 5000]);
const TIER = Object.fromEntries([...HOUSES, ...HOUSES_2].map((h) => [h.id, h.tier]));
export const houseTier = (id) => TIER[id] || null;
const pre = (...p) => (d) => p.some((x) => d.id.startsWith(x));
// each: id, text, reward, need (how many), family (at most one a day), and what counts:
//   jobs(def): the missions whose finished runs count (and `ok(rec)`: the run's checked result must also pass), or
//   prize(kind, reason): ledger rows that count (prize kinds, a race pot won)
export const DAILY = Object.freeze([
  { id: "holdups", text: "Finish 2 store holdups", reward: 3000, need: 2, family: "holdup", jobs: pre("hold-") },
  { id: "export-clean", text: "Deliver a car export without a scratch", reward: 3500, need: 1, family: "export", jobs: pre("export-"),
    ok: (r, d) => r.loot >= d.limits.maxLoot },
  { id: "race-win", text: "Win a street race", reward: 2500, need: 1, family: "race",
    prize: (kind, reason) => reason === "racepot" || kind.startsWith("race-ai-") },
  { id: "house-any", text: "Rob a target house", reward: 3000, need: 1, family: "house", jobs: (d) => !!houseTier(d.id) },
  { id: "house-mid-night", text: "Rob a mid-tier house at night", reward: 4500, need: 1, family: "house", jobs: (d) => houseTier(d.id) === "mid",
    ok: (r) => r.flags.includes("night") },
  { id: "house-high", text: "Rob a high-tier house", reward: 5000, need: 1, family: "house", jobs: (d) => houseTier(d.id) === "high" },
  { id: "side-jobs", text: "Finish 3 side jobs (taxi, ambulance, fire or vigilante)", reward: 2000, need: 3, family: "side",
    prize: (kind) => kind.startsWith("sj-") },
  { id: "street-events", text: "Step in at 2 street events", reward: 2500, need: 2, family: "event", prize: (kind) => kind.startsWith("ev-") },
  { id: "gang-job", text: "Finish a lab raid or a turf war for Dez", reward: 4000, need: 1, family: "gang", jobs: pre("lab-", "turf-") },
  { id: "courier", text: "Finish a courier run", reward: 2000, need: 1, family: "delivery", jobs: pre("courier-") },
  { id: "bounty", text: "Bring in a bounty for Walt", reward: 2500, need: 1, family: "bounty", jobs: (d) => d.id === "bounty-board" },
  { id: "contract", text: "Finish a contract for Elliot", reward: 4000, need: 1, family: "contract", jobs: pre("hit-") },
  { id: "getaway", text: "Drive a getaway for Nadia", reward: 3000, need: 1, family: "getaway", jobs: pre("getaway-") },
  { id: "crew-job", text: "Finish any job with a crew of 2 or more", reward: 3000, need: 1, family: "crew", jobs: () => true,
    ok: (r) => r.crew >= 2 },
  { id: "any-3", text: "Finish any 3 jobs", reward: 3500, need: 3, family: "any", jobs: () => true },
].map((c) => Object.freeze(c)));
export const dailyById = (id) => DAILY.find((c) => c.id === id) || null;

// the real jobs a challenge counts (never test jobs)
const jobsOf = (c) => (c.jobs ? allMissions().filter((d) => !d.test && c.jobs(d)) : []);
// can a player with these reputation levels ({ contact: level }) do it? (prize challenges: always)
export function dailyOpen(c, levels = {}) {
  if (!c.jobs) return true;
  return jobsOf(c).some((d) => minRepOf(d) <= ((levels && levels[d.contact]) || 1));
}

// a small seeded generator from a string (FNV-1a, then xorshift): the same account and day give the same set
function seeded(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  let x = h >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
// the day's three for an account (ids, in order): a seeded shuffle of the open ones, one per family
export function pickDaily(userId, day, levels = {}) {
  const rnd = seeded(`${userId}:${day}:dd-daily`);
  const open = DAILY.filter((c) => dailyOpen(c, levels));
  for (let i = open.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [open[i], open[j]] = [open[j], open[i]]; }
  const out = [], fam = new Set();
  for (const c of open) {
    if (out.length >= DAILY_COUNT) break;
    if (fam.has(c.family)) continue;
    fam.add(c.family); out.push(c.id);
  }
  return out;
}
// how far along: records = { runs: [{ id, loot, flags, crew }], prizes: [{ kind, reason }] } (that day's, from the
// server's own tables) -> how many count
export function dailyHave(c, records) {
  let n = 0;
  if (c.jobs) for (const r of records.runs || []) {
    const d = missionById(r.id);
    if (d && !d.test && c.jobs(d) && (!c.ok || c.ok(r, d))) n++;
  }
  if (c.prize) for (const p of records.prizes || []) if (c.prize(String(p.kind || ""), String(p.reason || ""))) n++;
  return n;
}

// ---------------------------------------------------------------- street events (street-events.js runs them)
// kind: name on screen, what pays (fixed), the most players (car events are one player's: the car is only in that
// player's world), how long a real run takes at the quickest (the prize gap, seconds)
export const EVENT_GROUP = "street";
export const STREET_EVENTS = Object.freeze({
  mugging: Object.freeze({ name: "MUGGING", text: "A mugging on the street", pay: 300, max: 4, gap: 60, w: 3 }),
  shootout: Object.freeze({ name: "GANG SHOOTOUT", text: "A gang shootout", pay: 2000, max: 4, gap: 90, w: 2 }),
  van: Object.freeze({ name: "CRASHED ARMORED VAN", text: "A crashed armored van", pay: 3000, max: 4, gap: 120, w: 1 }),
  carjack: Object.freeze({ name: "CAR THIEF", text: "A car being stolen", pay: 800, max: 1, gap: 60, w: 3 }),
  chase: Object.freeze({ name: "POLICE CHASE", text: "A police chase", pay: 1500, max: 1, gap: 90, w: 2 }),
  rare: Object.freeze({ name: "RARE CAR DELIVERY", text: "A rare car to deliver", pay: 2500, max: 1, gap: 120, w: 1 }),
});
export const EVENT_KINDS = Object.freeze(Object.keys(STREET_EVENTS));
export const EVENT_PAY = Object.freeze([200, 3000]);
export const eventKind = (k) => "ev-" + k;
// the prize table rows (worker/prizes.js spreads these into PRIZES)
export const EVENT_PRIZES = Object.freeze(Object.fromEntries(EVENT_KINDS.map((k) =>
  [eventKind(k), Object.freeze({ amount: STREET_EVENTS[k].pay, gap: STREET_EVENTS[k].gap, group: EVENT_GROUP })])));
