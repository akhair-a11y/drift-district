// Online plan 38.4 (co-op R67, R68, R70, R73): the convoy ambush, the prison break, two hostage rescues and the
// military base raid (PLAN.md "Missions": "Rescue / prison break: break a contact out of a police convoy or the
// station, $15,000 - $35,000, 2-4"; hostage rescue; the base raid that steals a tank). Pure data, shared by the game
// (convoy.js, rescue.js, hostage.js and base-raid.js build the runs) and the server (worker/missions.js checks and pays
// through catalogue.js). No imports.
//
// Every job here is an activity of the job's own id (like 38.1's trucks and shops), so the 37.5 minigame bridge
// (missions/engine.js) reserves it for a signed-in leader, invites the crew by account name and pays once through the
// server when the run is won. Guests play every one for fun: no pay and no API call.
//  - Convoy ambush (the gang boss, Rep 3, a crew of 2-4): a prisoner van with a cruiser in front and one behind drives a
//    road loop. Stop it, break the van's lock (or blow it), get Dez's man into a car and to the safehouse with no stars.
//  - Prison break (the bail bondsman, Rep 3, a crew of 2-4): in through the precinct's back door to the holding cells,
//    the keys from the desk (or cut the lock: loud), the client out of the cell, into a car, to the safehouse, no stars.
//    Both pay the job's fee + a top-up for speed (full when the contact is delivered within `fast` s of the release,
//    nothing `slow` s after), whole $2,500s.
//  - Hostage rescue (the bondsman, Rep 2, or the broker, Rep 3, crew 1-4): hostages held in a guarded building. Free
//    them (E), take them out and walk (or drive) them to the safe zone alive; the kidnappers shoot a tied hostage every
//    `exec` seconds while any of them is still standing. Pay: the fee + so much a hostage saved. All dead: failed.
//  - Military base raid (the gang boss, Rep 4, a crew of 2-4): into the Guard's tank yard past the soldiers, take a
//    tank (the army comes after it: 5 stars, tank-response), get it and the whole crew to the drop-off. Pay: the fee +
//    the tank's condition (whole $5,000s: every 20% of its health).
//  `respawn`: one crew at a time per job; a hit place has nothing on it for a while after.

// ---------------------------------------------------------------- shared tuning
export const RESCUE = Object.freeze({
  skyY: 520, skyStep: 14,              // the insides (cells, hostage rooms) sit this high over their lots (above 38.1's)
  startR: 2.6,
  followR: 1.8, walk: 4.2,             // a freed contact / hostage keeps this close to whoever they follow, at this pace
  boardR: 5,                           // they get into the car of the one they follow from this close (it stopped or not)
  safeR: 9,                            // the safehouse / safe zone: this close (on foot or in a car)
  starR: 140,                          // the alarm's stars reach whoever is this close
});

// ---------------------------------------------------------------- the convoy ambush
// the van (a police prisoner van) drives one loop (picked per run from the seed) with a cruiser `gap` m in front and
// one behind; `meet`: where the contact meets you; `safe`: the safehouse (open ground near it, by a road)
export const CONVOY = Object.freeze({
  id: "convoy-ambush", name: "Convoy ambush: the prisoner van", contact: "boss", minRep: 3,
  fee: 15000, top: 20000, step: 2500, minTime: 150, maxTime: 1500, cooldown: 40, respawn: 30, xp: 1400,
  cruise: 10, lane: 2.1, gap: 13,
  stopAt: 45, shotMul: 3, escortDown: 50, floor: 15,   // the van's damage meter stops it; an escort under 50% halts the convoy
  blockSec: 3, blockR: 25, blastR: 10, blastMin: 3,
  lockSec: 2, backR: 2.8,
  stars: 3, officers: 1, perEscort: 2, officersMax: 6,
  fast: 150, slow: 480, dropSec: 420,                  // the top-up's clock; seven minutes on its rounds: it gets to the prison
  meet: Object.freeze([200, -100]), safe: Object.freeze([300, -250]), spawnAhead: 200,
  loops: Object.freeze([
    [[132, -32], [224, -32], [224, -124], [132, -124]],
    [[178, 14], [224, 14], [224, -124], [178, -124]],
    [[132, -78], [224, -78], [224, -170], [132, -170]],
  ].map((l) => Object.freeze(l.map((p) => Object.freeze(p))))),
  risk: "Extreme",
  desc: "One of Dez's people is on the transfer van to the county lockup. Two cruisers ride with it. Stop it and get him out.",
});

// ---------------------------------------------------------------- the prison break (the precinct's holding cells)
export const PRISON = Object.freeze({
  id: "prison-break", name: "Prison break: the precinct cells", contact: "bondsman", minRep: 3,
  site: "precinct", fee: 15000, top: 20000, step: 2500, minTime: 150, maxTime: 1500, cooldown: 40, respawn: 30, xp: 1400,
  keySec: 3, cutSec: 10, officers: 2, officersMax: 4, stars: 3,
  fast: 150, slow: 480, safe: Object.freeze([-150, 150]),
  risk: "Extreme",
  desc: "Walt's client can't make bail and won't last a week inside. The precinct's cells have a back door. Get them out.",
});

// ---------------------------------------------------------------- hostage rescues
// each: the built map's lot it stands on (`near`, of `kinds`), the hostages (`hostages`, each `per` dollars), the
// kidnappers (`guards`, +1 per extra crew member, at most the posts), and the safe zone (`safe`: open ground near it)
export const HOSTAGE = Object.freeze({ exec: 25, execFirst: 35, freeSec: 1.5, minTime: 90, maxTime: 1200, respawn: 30 });
export const HOSTAGES = Object.freeze([
  { id: "hostage-walkup", name: "Hostage rescue: Corliss walk-up", contact: "bondsman", minRep: 2, near: [-61, -29], kinds: ["block"],
    hostages: 4, per: 2000, fee: 10000, guards: 3, cooldown: 30, xp: 900, safe: [-35, -115], risk: "High",
    desc: "A skip Walt was after took his landlord's family hostage in a walk-up. Get them out alive." },
  { id: "hostage-offices", name: "Hostage rescue: Halden offices", contact: "broker", minRep: 3, near: [16, -161], kinds: ["block"],
    hostages: 4, per: 3000, fee: 13000, guards: 4, cooldown: 40, xp: 1200, safe: [80, -224], risk: "Extreme",
    desc: "Elliot's client's accountants are held on the top floor of the Halden offices. The client pays for every one." },
].map((h) => Object.freeze({ ...h, near: Object.freeze(h.near), kinds: Object.freeze(h.kinds), safe: Object.freeze(h.safe) })));
export const hostageById = (id) => HOSTAGES.find((h) => h.id === id) || null;

// ---------------------------------------------------------------- the military base raid (the tank yard)
export const BASE = Object.freeze({
  id: "base-raid", name: "Military base raid: the tank yard", contact: "boss", minRep: 4,
  site: "tankyard", fee: 25000, top: 25000, step: 5000, minTime: 120, maxTime: 1500, cooldown: 60, respawn: 45, xp: 2500,
  soldiers: 3, soldiersMax: 6, spotR: 22, alarmStars: 3, tankStars: 5,
  dropR: 14, crewR: 40, meet: Object.freeze([150, -330]), drop: Object.freeze([-40, -300]),
  risk: "Extreme",
  desc: "Dez has a buyer for a Guard tank. The yard at the docks keeps three. Get one out, and get everyone out with it.",
});

// ---------------------------------------------------------------- pay
// the top-up for getting the contact out quickly: full within `fast` s of the release, nothing `slow` s after, whole steps
export function rescueLoot(J, sec) {
  const k = Math.max(0, Math.min(1, (J.slow - sec) / (J.slow - J.fast)));
  return Math.floor((J.top * k) / J.step) * J.step;
}
export const hostageLoot = (H, saved) => Math.max(0, Math.min(H.hostages, saved | 0)) * H.per;
// the stolen tank's condition (health 0-100): every 20% is one $5,000 step
export const tankLoot = (hp) => Math.max(0, Math.min(BASE.top, Math.floor(Math.max(0, Math.min(100, hp)) / 20) * BASE.step));

// ---------------------------------------------------------------- the jobs (catalogue.js registers them)
const job = (J, o) => ({
  id: J.id, name: J.name, contact: J.contact, minRep: J.minRep, minigame: J.id, start: J.id,
  payout: { min: J.fee, max: J.fee + (o.maxLoot ?? J.top) },
  limits: { minTime: J.minTime, maxTime: J.maxTime, maxLoot: o.maxLoot ?? J.top },
  lootStep: o.step ?? J.step, respawn: J.respawn, cooldown: J.cooldown, risk: J.risk, xp: J.xp, tab: "Jobs", description: J.desc, ...o.extra,
});
export const RESCUES_MISSIONS = Object.freeze([
  job(CONVOY, { extra: { crew: { min: 2, max: 4 }, crewOnly: true, group: "Heists", tags: ["Armed", "On the move", "Driving"],
    steps: [{ kind: "minigame", name: CONVOY.id, place: CONVOY.id, text: "Meet Dez's driver and hit the prisoner convoy" }] } }),
  job(PRISON, { extra: { crew: { min: 2, max: 4 }, crewOnly: true, group: "Heists", tags: ["Armed", "Stealth", "Driving"],
    steps: [{ kind: "minigame", name: PRISON.id, place: PRISON.id, text: "Go to the precinct's back door and break the client out" }] } }),
  ...HOSTAGES.map((H) => job({ ...H, top: H.hostages * H.per, step: H.per, minTime: HOSTAGE.minTime, maxTime: HOSTAGE.maxTime, respawn: HOSTAGE.respawn,
    desc: `${H.desc} ${H.hostages} hostages, $${H.per.toLocaleString("en-US")} each saved.` }, {
    extra: { crew: { min: 1, max: 4 }, group: "Street jobs", tags: ["Armed"],
      steps: [{ kind: "minigame", name: H.id, place: H.id, text: `Go to the ${H.name.replace(/^Hostage rescue: /, "")} and get the hostages out` }] } })),
  job(BASE, { extra: { crew: { min: 2, max: 4 }, crewOnly: true, group: "Heists", tags: ["Armed", "Driving"],
    steps: [{ kind: "minigame", name: BASE.id, place: BASE.id, text: "Meet Dez's man by the docks and raid the tank yard" }] } }),
].map((m) => Object.freeze(m)));
