// Online plan 38.1 (co-op R64): armored trucks, a jewelry shop and a bank branch (PLAN.md "Missions": "armored
// trucks", "Armored truck, smuggling, bigger jobs: $10,000 - $40,000"). Pure data, shared by the game
// (armored-truck.js and jewelry-bank.js build the runs) and the server (worker/missions.js checks and pays through
// catalogue.js). No imports.
//
// Every job here is an activity of the job's own id (like 37.3's houses and 37.4's pack 1), so the 37.5 minigame bridge
// (missions/engine.js) reserves it for a signed-in leader, invites the crew by account name and pays once through the
// server when the run is won. Guests play every one for fun: no pay and no API call.
//  - Armored truck (the gang boss, Rep 2, or the broker, Rep 3; a crew of 2-4): a cash truck drives one of a few road
//    loops. Stop it (shoot it up, ram it, box it in), blow the back doors (a grenade, a sticky bomb, a rocket, or the
//    charge you plant with E), grab the cash bags (8 kg each, 24 kg a player) and get clear with no stars. Pay: the
//    job's fee + the bags you got away with, whole bags only, capped by the server.
//  - Jewelry shop (the fixer, Rep 2, crew 1-4): smash the display cases before the police get there, out the door, to
//    the getaway spot. Pay: $5,000 + what was in the cases you emptied (whole $250s), at most $15,000.
//  - Bank branch (the fixer, Rep 3, crew 1-4): the tellers' drawers, the manager's keycard (or the drill) for the vault,
//    the vault's bags, then the getaway spot. Pay: $15,000 + the cash (whole $500s), at most $40,000.
//  `respawn`: one crew at a time per job; a robbed shop, bank or truck run has nothing to take for a while after.

export const CARRY_KG = 24;   // what one player can carry (as 37.3's houses)

// ---------------------------------------------------------------- armored trucks
// each truck job: its fee (payout.min), its bags (worth `bag` each, `kg` each), the contact, the guards that ride in
// it (+1 per extra crew member, at most 5), the loops it can drive (picked per run: each a list of road points [x, z]
// in order, the loop closes back to the first), and where the contact meets you (`meet`, put on open ground near it).
export const TRUCK = Object.freeze({
  minTime: 120, maxTime: 1500, cooldown: 30, respawn: 20,
  cruise: 11, lane: 2.1,              // m/s (about 40 km/h), metres right of the road's middle
  armor: 1,                           // (v.armor: a rocket or a blast next to it dents it like a tank instead of blowing it up)
  stopAt: 45,                         // engine damage (0-100) that stops it
  shotMul: 4,                         // bullets and bumps count this much more toward stopping it (tyres, engine)
  blastR: 10, blastMin: 3,            // a hit while an explosion is this close and fresh is a blast: it opens a stopped truck
  floor: 15,                          // its health never drops under this (it never burns: the cash is inside)
  blockSec: 3,                        // held still this long while trying to drive with a player close by: boxed in
  blockR: 25,
  chargeSec: 2, fuse: 5, backR: 2.6,  // plant the charge at the back doors (hold E), it goes off this long after
  grabR: 2.2, grabSec: 0.6,
  stars: 2, blownStars: 3, starR: 140, // the truck radios in when it's stopped; the blast brings more
  clearR: 150,                        // get this far from where it stopped, with no stars, to get away
  kg: 8,
  spawnAhead: 220,                    // the truck starts this far along its loop from the point nearest the meet
});
export const TRUCKS = Object.freeze([
  { id: "truck-midtown", name: "Armored truck: Midtown run", contact: "boss", minRep: 2, fee: 10000, bags: 8, bag: 2000, guards: 2, xp: 900,
    meet: [118, -128], risk: "High",
    loops: [
      [[86, -78], [178, -78], [178, -170], [86, -170]],
      [[40, -32], [132, -32], [132, -124], [40, -124]],
      [[86, -32], [178, -32], [178, -124], [86, -124]],
    ],
    desc: "Dez knows when the Midtown cash truck does its rounds. Stop it, blow the back, take the bags." },
  { id: "truck-harbour", name: "Armored truck: Harbour run", contact: "broker", minRep: 3, fee: 10000, bags: 10, bag: 2000, guards: 3, xp: 1200,
    meet: [196, 36], risk: "Extreme",
    loops: [
      [[132, 14], [224, 14], [224, 92], [168, 168]],
      [[178, 14], [316, 16], [224, 92]],
      [[132, 14], [224, 14], [224, 92]],
    ],
    desc: "Elliot's client wants the harbour cash truck hit between pickups. Three guards ride with the money." },
].map((t) => Object.freeze({ ...t, meet: Object.freeze(t.meet), loops: Object.freeze(t.loops.map((l) => Object.freeze(l.map((p) => Object.freeze(p))))) })));
export const truckById = (id) => TRUCKS.find((t) => t.id === id) || null;

// ---------------------------------------------------------------- the jewelry shop and the bank branch
// each: the built map's lot it stands on (`near`: the lot nearest that point, of `kinds`), the inside's size and its
// high spot (built above its own lot, like the holdup stores), the police (`police` seconds after the alarm: then the
// stars), the getaway spot (`escape`: a point a few hundred metres off, put on open ground; reaching it banks what you
// carry and the driver loses the cops for you).
export const SHOP = Object.freeze({ skyY: 440, skyStep: 12, startR: 2.4, near: 1.7, escapeR: 6 });
export const JEWEL = Object.freeze({
  id: "jewel-marina", name: "Opaline Jewellers", near: Object.freeze([216, 150.6]), kinds: Object.freeze(["shopfront"]),
  escape: Object.freeze([126, 232]), fee: 5000, step: 250, minTime: 60, maxTime: 900, cooldown: 30, respawn: 30, xp: 700,
  smashSec: 1.2, police: 45, stars: 3, guards: 0,
  // the display cases: [x, z] inside (local, front wall +z), what each holds ($, whole $250s), kg (light: rings, watches)
  cases: Object.freeze([
    [-4, 1.6, 1000], [-1.5, 1.6, 750], [1.5, 1.6, 750], [4, 1.6, 1000],
    [-4, -1.2, 1250], [-1.5, -1.2, 1000], [1.5, -1.2, 1000], [4, -1.2, 1250],
    [-2.2, -3.3, 1000], [2.2, -3.3, 1000],
  ].map((c) => Object.freeze({ x: c[0], z: c[1], value: c[2], kg: 1 }))),
});
export const BANK = Object.freeze({
  id: "bank-branch", name: "Ironbridge Savings", near: Object.freeze([135.2, -194.5]), kinds: Object.freeze(["block"]),
  escape: Object.freeze([20, -250]), fee: 15000, step: 500, minTime: 90, maxTime: 1200, cooldown: 45, respawn: 45, xp: 1500,
  police: 75, stars: 3, guards: 2,
  tellerSec: 2, keySec: 3, cardSec: 3, drillSec: 25, grabSec: 0.8,
  // the tellers' drawers (cash, no weight), and the vault's bags ($, kg)
  tellers: Object.freeze([[-3, -1.2, 1000], [0, -1.2, 1000], [3, -1.2, 1000]].map((c) => Object.freeze({ x: c[0], z: c[1], value: c[2], kg: 0 }))),
  vault: Object.freeze([[-6.2, -4.4], [-4.6, -4.4], [-6.2, -3.2], [-4.6, -3.2]].map((c) => Object.freeze({ x: c[0], z: c[1], value: 5500, kg: 10 }))),
});
export const SHOPS = Object.freeze([JEWEL, BANK]);
const sum = (l) => l.reduce((s, i) => s + i.value, 0);
export const shopLoot = (S) => (S === BANK ? sum(BANK.tellers) + sum(BANK.vault) : sum(JEWEL.cases));   // what the place holds in all
export const shopById = (id) => SHOPS.find((s) => s.id === id) || null;

// ---------------------------------------------------------------- the jobs (catalogue.js registers them)
const TRUCK_MISSIONS = TRUCKS.map((t) => ({
  id: t.id, name: t.name, contact: t.contact, minRep: t.minRep, minigame: t.id, start: t.id,
  crew: { min: 2, max: 4 }, crewOnly: true,
  steps: [{ kind: "minigame", name: t.id, place: t.id, text: `Meet the contact for the ${t.name.replace(/^Armored truck: /, "")} and take the job` }],
  payout: { min: t.fee, max: t.fee + t.bags * t.bag },
  limits: { minTime: TRUCK.minTime, maxTime: TRUCK.maxTime, maxLoot: t.bags * t.bag },
  lootStep: t.bag, respawn: TRUCK.respawn, cooldown: TRUCK.cooldown + (t.minRep - 2) * 10,
  risk: t.risk, tags: ["Armed", "On the move", "Driving"], xp: t.xp, tab: "Jobs", group: "Robberies",
  description: `${t.desc} Crew of 2-4. $${t.bag.toLocaleString("en-US")} a bag, ${t.bags} bags, ${TRUCK.kg} kg each.`,
}));
const SHOP_MISSIONS = [
  { id: JEWEL.id, name: `Jewelry shop: ${JEWEL.name}`.slice(0, 40), contact: "fixer", minRep: 2, minigame: JEWEL.id, start: JEWEL.id,
    crew: { min: 1, max: 4 },
    steps: [{ kind: "minigame", name: JEWEL.id, place: JEWEL.id, text: `Go to ${JEWEL.name} on the Marina and start the job at the door` }],
    payout: { min: JEWEL.fee, max: JEWEL.fee + shopLoot(JEWEL) },
    limits: { minTime: JEWEL.minTime, maxTime: JEWEL.maxTime, maxLoot: shopLoot(JEWEL) },
    lootStep: JEWEL.step, respawn: JEWEL.respawn, cooldown: JEWEL.cooldown, risk: "High", tags: ["Armed"], xp: JEWEL.xp, tab: "Jobs", group: "Robberies",
    description: `Nadia wants ${JEWEL.name} cleaned out. Smash the cases before the police get there, then make the getaway spot.` },
  { id: BANK.id, name: `Bank job: ${BANK.name}`.slice(0, 40), contact: "fixer", minRep: 3, minigame: BANK.id, start: BANK.id,
    crew: { min: 1, max: 4 },
    steps: [{ kind: "minigame", name: BANK.id, place: BANK.id, text: `Go to the ${BANK.name} branch in Northgate and start the job at the door` }],
    payout: { min: BANK.fee, max: BANK.fee + shopLoot(BANK) },
    limits: { minTime: BANK.minTime, maxTime: BANK.maxTime, maxLoot: shopLoot(BANK) },
    lootStep: BANK.step, respawn: BANK.respawn, cooldown: BANK.cooldown, risk: "Extreme", tags: ["Armed"], xp: BANK.xp, tab: "Jobs", group: "Robberies",
    description: `A small ${BANK.name} branch with two guards. Empty the tellers, get the manager's keycard or drill the vault, then make the getaway spot.` },
];
export const ROBBERIES2_MISSIONS = Object.freeze([...TRUCK_MISSIONS, ...SHOP_MISSIONS].map((m) => Object.freeze(m)));
