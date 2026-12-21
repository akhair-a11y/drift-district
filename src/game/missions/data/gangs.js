// Online plan 38.3 (co-op R71, R75): the gang boss's chem-lab raids and turf wars (PLAN.md "Missions": "drug-lab
// raid", "turf war"; kept original: a "cook house" or "chem lab", no real drug names). Pure data, shared by the game
// (lab-raid.js and turf.js build the runs) and the server (worker/missions.js checks and pays through catalogue.js).
// No imports.
//
// Every job here is an activity of the job's own id (like 37.3's houses and 38.1's robberies), so the 37.5 minigame
// bridge (missions/engine.js) reserves it for a signed-in leader, invites the crew by account name and pays once
// through the server when the run is won. Guests play every one for fun: no pay and no API call.
//  - Lab raid (Dez Holloway, the gang boss, Rep 2-3, crew 1-4): a rival crew's cook house, inside one building. Go in,
//    clear the gunmen, take the product (crates, 6 kg each, 24 kg a player), get out and lose your stars: whatever a
//    player gets clear with is banked. Go back in for more. Pay: the job's fee + the crates banked (whole crates).
//  - Turf war (the gang boss, Rep 1-2, crew 1-4): a street corner. Defend it, or take it from the crew holding it and
//    then hold it, against waves of their gunmen (LAST STAND's hold-the-point: enemies in the ring with nobody of yours
//    there lose it). Pay: the job's fee + a share per wave held (the take counts as one), paid when the corner holds.
//  `respawn`: one crew at a time per job; a raided lab or a settled corner has nothing in it for a while after.

export const CARRY_KG = 24;   // what one player can carry (as 37.3's houses and 38.1's bags)

// the rival crew both kinds of job are against (an original name; their colours are in lab-raid.js and turf.js)
export const RIVALS = Object.freeze({ name: "the Kestrel Street crew", short: "Kestrels" });

// ---------------------------------------------------------------- lab raids
// each lab: the built map's lot it stands on (`near`: the lot nearest that point, of `kinds`), its fee, its crates
// (worth `crate` each, LAB.kg each), its gunmen (+1 per extra crew member, at most `maxGunmen`), the room it is
// (`room`: lab-raid.js's layouts) and the job's xp, risk, cooldown and restock
export const LAB = Object.freeze({
  skyY: 500, skyStep: 12,   // the insides sit this high over their lots (above the robbery houses, stores and banks)
  startR: 2.4, near: 1.7,
  minTime: 90, maxTime: 1200,
  kg: 6, grabSec: 1.0,      // a crate: 6 kg (four a player), E for a second
  stars: 2,                 // the shooting was heard: stepping out after it brings 2 stars
  clearR: 140,              // get this far from the door with no stars and what you carry is banked
});
export const LABS = Object.freeze([
  { id: "lab-drycreek", name: "Dry Creek cook house", near: [-410.6, -212.5], kinds: ["barn"], room: "barn", area: "out in Dry Creek",
    minRep: 2, fee: 8000, crates: 6, crate: 1000, gunmen: 4, maxGunmen: 6, xp: 900, risk: "High", cooldown: 30, respawn: 30,
    desc: "Dez says the Kestrels cook in an old barn out in Dry Creek. Clear it out and bring back what's on the tables." },
  { id: "lab-docks", name: "Dockside chem lab", near: [264.2, -325.4], kinds: ["warehouse"], room: "warehouse", area: "at the docks",
    minRep: 3, fee: 10000, crates: 10, crate: 1000, gunmen: 6, maxGunmen: 8, xp: 1300, risk: "Extreme", cooldown: 40, respawn: 40,
    desc: "The Kestrels' big chem lab sits in a dockside warehouse with six guns inside. Dez wants it shut and the product taken." },
].map((l) => Object.freeze({ ...l, near: Object.freeze(l.near), kinds: Object.freeze(l.kinds) })));
export const labById = (id) => LABS.find((l) => l.id === id) || null;
export const labLoot = (L) => L.crates * L.crate;

// ---------------------------------------------------------------- turf wars
// each corner: where the ring is (`at`: open ground by a junction), the mode (defend: waves come for it; take: a
// garrison holds it, clear them and stand in the ring until it's yours, then hold it against the waves), the waves
// (enemies each, +30% a player past the first), the garrison, the fee and what each wave held adds (`perWave`)
export const TURF = Object.freeze({ minTime: 90, maxTime: 1200, holdR: 5, half: 26 });
export const CORNERS = Object.freeze([
  { id: "turf-eastridge", name: "Eastridge corner", at: [238, -156], mode: "defend", area: "Eastridge",
    minRep: 1, fee: 4000, perWave: 1000, waves: [5, 6, 8, 10], garrison: 0, xp: 500, risk: "Medium", cooldown: 20, respawn: 15,
    desc: "The Kestrels want Dez's Eastridge corner. Stand on it and hold it through four waves." },
  { id: "turf-midtown", name: "Midtown corner", at: [-56, -112], mode: "take", area: "Midtown",
    minRep: 1, fee: 5000, perWave: 1250, waves: [6, 8, 10], garrison: 5, xp: 650, risk: "Medium", cooldown: 20, respawn: 15,
    desc: "Five Kestrels hold a Midtown corner Dez wants. Take it, then hold it while they come back for it." },
  { id: "turf-neon", name: "Neon Row corner", at: [44, 146], mode: "take", area: "the Neon district",
    minRep: 2, fee: 6000, perWave: 1200, waves: [6, 8, 10, 12], garrison: 6, xp: 850, risk: "High", cooldown: 25, respawn: 20,
    desc: "The Kestrels' best corner, on Neon Row. Take it off them and hold it through four waves." },
].map((c) => Object.freeze({ ...c, at: Object.freeze(c.at), waves: Object.freeze(c.waves) })));
export const cornerById = (id) => CORNERS.find((c) => c.id === id) || null;
// the paid units of a corner: the waves, and the take (a "take" corner)
export const turfUnits = (C) => C.waves.length + (C.mode === "take" ? 1 : 0);
export const turfLoot = (C) => turfUnits(C) * C.perWave;

// ---------------------------------------------------------------- the jobs (catalogue.js registers them)
const LAB_MISSIONS = LABS.map((L) => ({
  id: L.id, name: `Lab raid: ${L.name}`.slice(0, 40), contact: "boss", minRep: L.minRep, minigame: L.id, start: L.id,
  crew: { min: 1, max: 4 },
  steps: [{ kind: "minigame", name: L.id, place: L.id, text: `Go to the ${L.name} ${L.area} and start the raid at the door` }],
  payout: { min: L.fee, max: L.fee + labLoot(L) },
  limits: { minTime: LAB.minTime, maxTime: LAB.maxTime, maxLoot: labLoot(L) },
  lootStep: L.crate, respawn: L.respawn, cooldown: L.cooldown,
  risk: L.risk, tags: ["Armed"], xp: L.xp, tab: "Jobs", group: "Turf",
  description: `${L.desc} ${L.gunmen} gunmen, ${L.crates} crates of $${L.crate.toLocaleString("en-US")} (${LAB.kg} kg each). Crew of 1-4.`,
}));
const TURF_MISSIONS = CORNERS.map((C) => ({
  id: C.id, name: `Turf war: ${C.name}`.slice(0, 40), contact: "boss", minRep: C.minRep, minigame: C.id, start: C.id,
  crew: { min: 1, max: 4 },
  steps: [{ kind: "minigame", name: C.id, place: C.id, text: `Go to the ${C.name} in ${C.area} and start the turf war` }],
  payout: { min: C.fee, max: C.fee + turfLoot(C) },
  limits: { minTime: TURF.minTime, maxTime: TURF.maxTime, maxLoot: turfLoot(C) },
  lootStep: C.perWave, respawn: C.respawn, cooldown: C.cooldown,
  risk: C.risk, tags: ["Armed"], xp: C.xp, tab: "Jobs", group: "Turf",
  description: `${C.desc} ${C.mode === "take" ? `Take it, then ${C.waves.length}` : C.waves.length} waves. Crew of 1-4.`,
}));
export const GANG_MISSIONS = Object.freeze([...LAB_MISSIONS, ...TURF_MISSIONS].map((m) => Object.freeze(m)));
