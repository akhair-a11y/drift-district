// Shared by the Room and client. The server accepts only known course versions.
// 38.5: the organizer's buy-in (grid.buyIn, one of RACE_POT.buyIns; 0 = no stakes) rides on setup; readying needs the
// same buy-in (a stake change resets readiness, like a course change). The money itself is the World's (race-pots.js).
import { RACE_POT } from "./missions/data/jobs.js";
// Clients choose a definition by key, never by a local array index.
export const COURSES = [
  { id: "raceway-1", name: "District Raceway", detail: "River jump · tunnel · dirt shortcut", km: 2.96 },
  { id: "breakwater-1", name: "Breakwater Run", detail: "Coastal sprint · marina hairpin", sprint: true },
  { id: "exchange-1", name: "Neon Exchange", detail: "City circuit · warehouse cut" },
  { id: "summit-1", name: "Summit Pass", detail: "Switchbacks · ridge tunnel" },
];
export const courseById = id => COURSES.find(c => c.id === id);
export const GRID_VERSION = 3;
export const RIDES = [
  { label: "Keep my car", handling: "Your setup" },
  { label: "Supercar", handling: "Top speed", type: "super", color: 0xe74836 },
  { label: "Muscle", handling: "Rear-wheel power", type: "muscle", color: 0xffad38 },
  { label: "Sedan", handling: "Balanced", type: "sedan", color: 0x3a80ee },
];

// Synchronous room transitions. Each entrant stores the same small lobby in
// their socket attachment, so the room can sleep or lose the organizer.
export function editGrid(previous, id, msg, now, newId) {
  if (msg.op === "join") {
    if (msg.version !== GRID_VERSION || previous?.started) return undefined;
    const g = previous || { id: newId(), course: COURSES[0].id, laps: 3, rev: 0, members: [], ready: [], rides: {}, started: false };
    if (g.members.includes(id)) return g;
    if (g.members.length >= 8) return undefined;
    return { ...g, members: [...g.members, id], rev: g.rev + 1, startAfter: now + 1500 };
  }
  const g = previous;
  if (!g || g.id !== msg.id || !g.members.includes(id)) return undefined;
  if (msg.op === "leave") {
    const members = g.members.filter(x => x !== id);
    if (!members.length) return null;
    return { ...g, members, rides: Object.fromEntries(members.map(x => [x, g.rides[x] || 0])), ready: g.ready.filter(x => x !== id), rev: g.rev + 1, startAfter: now + 1500 };
  }
  if (g.started) return undefined;
  if (msg.op === "setup" && id === g.members[0] && courseById(msg.course) && [1, 2, 3, 5].includes(msg.laps)) {
    const buyIn = RACE_POT.buyIns.includes(msg.buyIn) ? msg.buyIn : g.buyIn || 0;
    return { ...g, course: msg.course, laps: courseById(msg.course).sprint ? 1 : msg.laps, buyIn, ready: [], rev: g.rev + 1, startAfter: now + 1500 };
  }
  if (msg.op === "car" && Number.isInteger(msg.ride) && RIDES[msg.ride]) {
    return { ...g, rides: { ...g.rides, [id]: msg.ride }, ready: g.ready.filter(x => x !== id),
      rev: g.rev + 1, startAfter: now + 1500 };
  }
  if (msg.op === "ready" && (msg.ride || 0) === (g.rides[id] || 0) && msg.course === g.course && msg.laps === g.laps && (msg.buyIn || 0) === (g.buyIn || 0)) {
    const ready = g.ready.filter(x => x !== id);
    if (msg.on === true) ready.push(id);
    return { ...g, ready, rev: g.rev + 1, startAfter: now + 1500 };
  }
  if (msg.op === "start" && g.members[0] === id && msg.rev === g.rev &&
      g.ready.length === g.members.length && now >= g.startAfter) {
    return { ...g, started: true, slots: [...g.members], rev: g.rev + 1 };
  }
  return undefined;
}
