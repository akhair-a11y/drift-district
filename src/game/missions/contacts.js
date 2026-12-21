// Online plan 37.2: contacts and reputation. Pure data and maths, shared by the game (the job board, the calls) and
// the server (worker/missions.js gates and earns reputation), so no DOM, three.js or game globals here.
//
// Six original characters, one per kind of work (PLAN.md "Missions", "Contacts"). Each mission's data names its
// `contact` (catalogue.js CONTACT_IDS) and may set `minRep` (1-5, default 1). Finishing a paid job for a contact
// earns reputation XP with them (the job's `repXp`, default its `xp`); the level comes from REP_XP below.
// The server keeps the XP (worker/missions.js, stored with each finished job) and refuses a job whose level is too
// low; the browser only shows it. When a level goes up the contact "calls" (callsFor) with what just unlocked.
import { CONTACT_IDS, REP_MAX, allMissions } from "./catalogue.js";

// reputation XP needed to reach each level: REP_XP[level - 1] (level 1 is where everyone starts)
export const REP_XP = Object.freeze([0, 500, 1500, 3500, 7000]);

// `area`: where they work; `place`: a map place id for their map icon (null until gps.js shows contacts); `calls[level]`: what
// they say when you reach that level (short, shown as a phone call on the HUD)
export const CONTACTS = Object.freeze([
  { id: "fixer", name: "Nadia Voss", role: "Fixer", work: "Robberies and courier runs", area: "Downtown", place: null,
    blurb: "Knows which houses are empty and which safes are worth the noise.",
    calls: { 2: "You kept your head on that one. I've got more doors for you.", 3: "Word is you're reliable. The gated places are open to you now.",
      4: "I'm putting my best leads your way. Don't make me regret it.", 5: "You're my first call from now on. Anything I hear, you hear." } },
  { id: "broker", name: "Elliot Crane", role: "Broker", work: "Contracts", area: "Uptown", place: null,
    blurb: "Takes the calls nobody else will, and pays on delivery.",
    calls: { 2: "Clean work. I have a client who wants to meet you.", 3: "My clients are asking for you by name. Bigger contracts are open.",
      4: "The serious money is on your board now.", 5: "You're the best I've got. Every contract comes to you first." } },
  { id: "exporter", name: "Rosa Quintero", role: "Car exporter", work: "Export orders", area: "The docks", place: null,
    blurb: "Ships cars out of the docks. Wants them clean, fast and without a scratch.",
    calls: { 2: "Not a scratch on it. I have a longer list for you.", 3: "My buyers want the expensive ones now, and they want you to fetch them.",
      4: "The rare orders are yours if you want them.", 5: "Anything on my list, it's yours first." } },
  { id: "boss", name: "Dez Holloway", role: "Gang boss", work: "Turf and lab raids", area: "East side", place: null,
    blurb: "Runs the east side corners and wants the rest of them.",
    calls: { 2: "You held the corner. I've got more for you.", 3: "My people trust you now. The labs are next.",
      4: "You're in the inner circle. Big moves only.", 5: "This side of town listens to you as much as me." } },
  { id: "smuggler", name: "Iko Brandt", role: "Smuggler", work: "Boat runs", area: "The marina", place: null,
    blurb: "Moves cargo by sea from the marina, mostly at night.",
    calls: { 2: "Good run. The tide's with us, I have another.", 3: "The longer runs past the coast patrol are yours now.",
      4: "I'm trusting you with the big boats.", 5: "Every cargo on my books, you get first pick." } },
  { id: "bondsman", name: "Walt Pruitt", role: "Bail bondsman", work: "Bounties", area: "By the police station", place: null,
    blurb: "Pays for skips brought back, and pays more if they can still talk.",
    calls: { 2: "You brought them in. I've got a thicker file for you.", 3: "The dangerous skips are on your board now.",
      4: "The ones the police gave up on are yours.", 5: "Every warrant in this town crosses your desk first." } },
].map((c) => Object.freeze({ ...c, calls: Object.freeze(c.calls) })));
const BY_ID = new Map(CONTACTS.map((c) => [c.id, c]));
export const contactById = (id) => BY_ID.get(id) || null;
export const contactName = (id) => (BY_ID.get(id) || { name: id }).name;

// the level for an amount of reputation XP (1-5)
export function repLevel(xp) {
  let lv = 1;
  for (let i = 1; i < REP_XP.length; i++) if (xp >= REP_XP[i]) lv = i + 1;
  return Math.min(lv, REP_MAX);
}
// { level, xp, floor (XP where this level starts), next (XP for the next level, or null at 5) }
export function repProgress(xp) {
  const x = Number.isSafeInteger(xp) && xp > 0 ? xp : 0, level = repLevel(x);
  return { level, xp: x, floor: REP_XP[level - 1], next: level < REP_MAX ? REP_XP[level] : null };
}
export const minRepOf = (def) => (def && Number.isSafeInteger(def.minRep) && def.minRep > 1 ? Math.min(def.minRep, REP_MAX) : 1);
// reputation XP a finished, paid job earns with its contact
export const repXpOf = (def) => (def ? (Number.isSafeInteger(def.repXp) && def.repXp >= 0 ? def.repXp : def.xp) : 0);
export const repNeedText = (def) => `Rep ${minRepOf(def)} with ${contactName(def.contact)}`;

// { contactId: xp } -> { contactId: level } for every contact (missing ones are level 1)
export function levelsOf(xpByContact = {}) {
  return Object.fromEntries(CONTACT_IDS.map((id) => [id, repLevel((xpByContact && xpByContact[id]) || 0)]));
}

// the calls a change in levels produces: one per contact whose level went up, with the jobs that just unlocked
// (minRep above the old level and at most the new one). open(def) says which jobs this world offers (the live
// server never offers test jobs). before/after: { contactId: level }.
export function callsFor(before = {}, after = {}, open = (d) => !d.test) {
  const out = [];
  for (const c of CONTACTS) {
    const a = before[c.id] || 1, b = after[c.id] || 1;
    if (!(b > a)) continue;
    const unlocks = allMissions().filter((d) => d.contact === c.id && open(d) && minRepOf(d) > a && minRepOf(d) <= b).map((d) => d.name);
    const line = c.calls[b] || "You've earned more work.";
    const text = unlocks.length ? `${line} New: ${unlocks.join(", ")}.` : line;
    out.push({ contact: c.id, name: c.name, role: c.role, level: b, text, unlocks });
  }
  return out;
}

// The job board (JobMenu.jsx in contact mode): rows from engine.missionList() (each has contact, minRep, status) and
// the player's levels -> sections per contact. Only jobs you can take are listed: ready, on cooldown, in progress,
// and the jobs one level above your reputation (locked, "Rep 3 with ..."); jobs further up stay hidden until then.
export function boardSections(rows, levels = {}) {
  const sections = [];
  for (const c of CONTACTS) {
    const lv = levels[c.id] || 1;
    const jobs = rows.filter((j) => j.contact === c.id && (j.minRep || 1) <= lv + 1);
    sections.push({ contact: c, level: lv, jobs });
  }
  return sections;
}
