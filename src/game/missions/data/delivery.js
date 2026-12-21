// Online plan 38.2 (co-op R72): the courier run, boat smuggling and the helicopter cargo drop (PLAN.md "Missions":
// "Courier run: deliver a package across the map before a timer, with rival cars chasing ($1,000 - $4,000)",
// "Boat smuggling: pick up cargo at sea, get past the coast patrol, drop at a cove ($10,000 - $25,000)",
// "Helicopter cargo drop: fly crates between rooftops ($6,000 - $15,000)").
// Pure data, shared by the game (courier.js, smuggle.js, cargo-drop.js build the runs) and the server
// (worker/missions.js checks and pays through catalogue.js). No imports.
//
// Every job here is an activity of the job's own id (as 38.1's trucks and 38.5's getaways), so the 37.5 minigame bridge
// (missions/engine.js) reserves it for a signed-in leader, invites the crew by account name and pays once through the
// server when the run is won. Guests play every one for fun: no pay and no API call.
//  - Courier (the fixer or the smuggler, Rep 1, solo): take the package at the pickup, then drive it to the drop before
//    the timer, with rival cars chasing and ramming you. Pay: the job's fee + its top-up x (half for the time left,
//    half for the package's condition), whole $50s.
//  - Boat smuggling (the smuggler, Rep 2-3, crew 1-4): a job boat (or the boat you're in) at the marina; pick the cargo
//    up at sea, get past the patrol boats (spotted: stars, and the coast guard joins in; boarded: the cargo's seized),
//    drop it at the cove with no stars. Pay: the job's fee + the crates you still have (hits wash them overboard).
//  - Helicopter cargo drop (the smuggler or the broker, Rep 2, crew 1-4): a job helicopter at the heliport; hook each
//    crate up on the pickup roof (hover low over it, or land) and set it down on its drop roof. Pay: the job's fee + the
//    crates delivered (a hard knock while a crate hangs from the hook drops it).

export const DELIVERY_STEP = 50;   // courier loot is whole $50s

// ---------------------------------------------------------------- courier
// from / to: built places (WORLD.sites ids); the run snaps each to an open curb by a road (the start circle at `from`,
// the drop at `to`). The timer is the road route's length over `pace` m/s plus `grace` seconds.
export const COURIER = Object.freeze({
  minTime: 45, maxTime: 900, cooldown: 10, xp: 250,
  pickR: 8, dropR: 9, stopSpeed: 3,
  pace: 10, grace: 40,               // the timer: route metres / pace + grace (seconds)
  early: 0.4,                        // full time pay with this share of the timer left; none at zero
  rivalAfter: 6,                     // seconds after the pickup the rivals turn up (out of sight, behind you)
  rivalSpawn: [90, 150],             // metres from you
  rivalHp: 70, rivalSpeed: 23,       // their health, top chase speed (m/s)
  ramR: 26,                          // within this, they drive straight at you
  freeDamage: 5, perDamage: 0.012,   // the package's condition: the first 5 points of damage free, then 1.2% a point
});
export const COURIERS = Object.freeze([
  { id: "courier-uptown", name: "Courier: the Uptown parcel", contact: "fixer", minRep: 1, from: "racehq", to: "freight", rivals: 2,
    payout: Object.freeze({ min: 1000, max: 2500 }), xp: 250,
    desc: "Nadia needs a sealed parcel at the freight yard, fast. Two cars from a rival crew want it more than you do." },
  { id: "courier-docks", name: "Courier: the dockside satchel", contact: "smuggler", minRep: 1, from: "containers", to: "farm", rivals: 3,
    payout: Object.freeze({ min: 1500, max: 4000 }), xp: 350,
    desc: "Iko's satchel goes from the container docks to the farm on the far side of town. Three cars will try to run you off the road." },
].map((c) => Object.freeze(c)));
export const courierById = (id) => COURIERS.find((c) => c.id === id) || null;
export const courierTop = (c) => c.payout.max - c.payout.min;
// the package's condition 0-1 from the damage it took (0-100)
export const packageCondition = (dmg) => {
  const d = Math.max(0, Math.min(100, Number(dmg) || 0));
  return d <= COURIER.freeDamage ? 1 : Math.max(0, 1 - (d - COURIER.freeDamage) * COURIER.perDamage);
};
// time 0-1 from the share of the timer left (full with `early` or more left)
export const courierTime = (leftShare) => Math.max(0, Math.min(1, (Number(leftShare) || 0) / COURIER.early));
// the top-up a delivered package reports: the job's top-up x (half time, half condition), whole $50s (down)
export const courierLoot = (c, leftShare, dmg) =>
  Math.floor((courierTop(c) * (0.5 * courierTime(leftShare) + 0.5 * packageCondition(dmg))) / DELIVERY_STEP) * DELIVERY_STEP;
// the timer for a route of this many metres
export const courierTimer = (metres) => Math.round(Math.max(0, metres) / COURIER.pace + COURIER.grace);

// ---------------------------------------------------------------- boat smuggling
// start: the start circle on the quay near this point (a job boat waits in the water beside it); pickups: where the
// cargo floats, one picked per run (open sea, well clear of the islands and the sea heists' spots: the Anchorage, the
// Saltpan Rig, Kingfisher Island, Coral Key, Gull Rock and the wreck); cove: the drop (shallow water by the shore);
// patrols: [x, z, radius] the patrol boats circle (one boat each), across the straight line from the pickups to the cove
// and at least 100 m from the pickups and the cove (so loading and landing aren't seen by default).
export const SMUGGLE = Object.freeze({
  minTime: 120, maxTime: 1500, cooldown: 30, xp: 900,
  boat: "speed",
  pickR: 14, pickSec: 3, slow: 4,    // stop (slower than `slow` m/s) within pickR of the cargo for pickSec to load it
  dropR: 16, dropSec: 2,             // the same at the cove, with no stars
  spotR: 80, stars: 2,               // a patrol boat this close sees you (with the cargo aboard): stars
  chaseSec: 25, giveUpR: 220,        // a patrol that saw you chases this long, or until you're this far off
  boardR: 10, boardSec: 3,           // a patrol boat this close for this long while you're slow: boarded, the cargo seized
  lossEvery: 15,                     // every 15 points of damage the boat takes with the cargo aboard washes a crate overboard
  patrolSpeed: 9, chaseSpeed: 24,
});
export const SMUGGLES = Object.freeze([
  { id: "smuggle-east", name: "Smuggling: the east reef run", contact: "smuggler", minRep: 2, fee: 10000, crates: 4, crate: 2500, xp: 900, risk: "High",
    start: [306, 58], pickups: [[640, 230], [680, 160]], cove: [384, -430],
    patrols: [[540, 20, 60], [520, -180, 80]],
    desc: "Iko has crates floating off the east reef. Pick them up, slip past the patrol boats and land them at the north-east cove." },
  { id: "smuggle-south", name: "Smuggling: the long south run", contact: "smuggler", minRep: 3, fee: 10000, crates: 6, crate: 2500, xp: 1300, risk: "Extreme",
    start: [70, 330], pickups: [[260, 600], [280, 560]], cove: [-330, 318],
    patrols: [[400, 330, 80], [80, 430, 80], [-150, 420, 90]],
    desc: "The big one: six crates far out south, three patrol boats between you and the lighthouse cove. Bring friends." },
].map((s) => Object.freeze({ ...s, start: Object.freeze(s.start), cove: Object.freeze(s.cove),
  pickups: Object.freeze(s.pickups.map((p) => Object.freeze(p))), patrols: Object.freeze(s.patrols.map((p) => Object.freeze(p))) })));
export const smuggleById = (id) => SMUGGLES.find((s) => s.id === id) || null;
// crates left after the boat took this much damage with the cargo aboard
export const cratesLeft = (s, dmg) => Math.max(0, s.crates - Math.floor(Math.max(0, Number(dmg) || 0) / SMUGGLE.lossEvery));

// ---------------------------------------------------------------- helicopter cargo drop
// base: the heliport (WORLD.sites id) whose ground the start circle is on (`off` from it); a job helicopter hovers over
// the circle. pickup: the roof the crates wait on; drops: one roof per crate, in order. Each is the flat open roof
// nearest that point (found at run time, checked by check:delivery).
export const CARGO = Object.freeze({
  minTime: 90, maxTime: 1200, cooldown: 20,
  hookR: 7, hookUp: 14, hookSec: 2,   // hover within hookR (sideways) and hookUp metres over the roof, slow, for hookSec: hooked / set down
  maxSpd: 4,                          // slower than this (m/s) to hook or set down
  knock: 20,                          // the helicopter losing this much health with a crate on the hook drops it
  hover: 14,                          // the job helicopter waits this high over the start circle
  roofMin: 18,                        // a drop roof is at least this high over the ground
});
export const CARGOS = Object.freeze([
  { id: "cargo-towers", name: "Cargo drop: the tower roofs", contact: "smuggler", minRep: 2, fee: 6000, crate: 2000, xp: 700, risk: "Medium",
    base: "hp-pd", off: [-30, 4], pickup: [292, -56], drops: [[-16, 12], [16, 52], [16, -32]],
    desc: "Iko's crates sit on a roof by the police heliport. Hook them up one at a time and set each down on its roof across town." },
  { id: "cargo-harbour", name: "Cargo drop: the harbour roofs", contact: "broker", minRep: 2, fee: 7000, crate: 2000, xp: 900, risk: "High",
    base: "hp-docks", off: [-34, -8], pickup: [188, -220], drops: [[372, -120], [328, -104], [16, -160], [132, -196]],
    desc: "Elliot's client moves four crates over the harbour roofs. Low and slow on the hook: knock one and it's gone." },
].map((c) => Object.freeze({ ...c, off: Object.freeze(c.off), pickup: Object.freeze(c.pickup), drops: Object.freeze(c.drops.map((d) => Object.freeze(d))) })));
export const cargoById = (id) => CARGOS.find((c) => c.id === id) || null;

// ---------------------------------------------------------------- the jobs (catalogue.js registers them)
const usd = (n) => "$" + n.toLocaleString("en-US");
const COURIER_MISSIONS = COURIERS.map((c) => ({
  id: c.id, name: c.name, contact: c.contact, minRep: c.minRep, minigame: c.id, start: c.id,
  crew: { min: 1, max: 1 },
  steps: [{ kind: "minigame", name: c.id, place: c.id, text: "Take the package at the pickup and get it to the drop before the timer" }],
  payout: { min: c.payout.min, max: c.payout.max },
  limits: { minTime: COURIER.minTime, maxTime: COURIER.maxTime, maxLoot: courierTop(c) },
  lootStep: DELIVERY_STEP, cooldown: COURIER.cooldown, risk: c.rivals >= 3 ? "Medium" : "Low", tags: ["Driving", "On the move"],
  xp: c.xp, tab: "Jobs", group: "Street jobs",
  description: `${c.desc} Pay ${usd(c.payout.min)}-${usd(c.payout.max)}: faster and cleaner pays more.`,
}));
const SMUGGLE_MISSIONS = SMUGGLES.map((s) => ({
  id: s.id, name: s.name, contact: s.contact, minRep: s.minRep, minigame: s.id, start: s.id,
  crew: { min: 1, max: 4 },
  steps: [{ kind: "minigame", name: s.id, place: s.id, text: "Take the job boat at the marina, pick up the cargo at sea and land it at the cove" }],
  payout: { min: s.fee, max: s.fee + s.crates * s.crate },
  limits: { minTime: SMUGGLE.minTime, maxTime: SMUGGLE.maxTime, maxLoot: s.crates * s.crate },
  lootStep: s.crate, cooldown: SMUGGLE.cooldown + (s.minRep - 2) * 10, risk: s.risk, tags: ["Boat", "On the move"],
  xp: s.xp, tab: "Jobs", group: "Street jobs",
  description: `${s.desc} Crew of 1-4. ${s.crates} crates, ${usd(s.crate)} each.`,
}));
const CARGO_MISSIONS = CARGOS.map((c) => ({
  id: c.id, name: c.name, contact: c.contact, minRep: c.minRep, minigame: c.id, start: c.id,
  crew: { min: 1, max: 4 },
  steps: [{ kind: "minigame", name: c.id, place: c.id, text: "Take the job helicopter at the heliport and fly the crates between the roofs" }],
  payout: { min: c.fee, max: c.fee + c.drops.length * c.crate },
  limits: { minTime: CARGO.minTime, maxTime: CARGO.maxTime, maxLoot: c.drops.length * c.crate },
  lootStep: c.crate, cooldown: CARGO.cooldown, risk: c.risk, tags: ["Air", "On the move"],
  xp: c.xp, tab: "Jobs", group: "Street jobs",
  description: `${c.desc} ${c.drops.length} crates, ${usd(c.crate)} each.`,
}));
export const DELIVERY_MISSIONS = Object.freeze([...COURIER_MISSIONS, ...SMUGGLE_MISSIONS, ...CARGO_MISSIONS].map((m) => Object.freeze(m)));
