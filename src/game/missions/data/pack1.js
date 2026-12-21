// Online plan 37.4: mission pack 1 (PLAN.md "Missions": store holdup, assassination contract, car export order).
// Pure data, shared by the game (holdup.js, assassination.js, export.js build the runs) and the server
// (worker/missions.js checks and pays through catalogue.js). Its one import is the 35.1 car catalogue, itself pure.
//
// Every job here is an activity of the job's own id (like the 37.3 houses), so the 37.5 minigame bridge
// (missions/engine.js) reserves it for a signed-in leader, invites the crew by account name and pays once through
// the server when the run is won. Guests play every one for fun: no pay and no API call.
//  - Store holdup (the gang boss, Dez Holloway, Rep 1): aim at the clerk and the till goes into a bag; the loot is
//    what was in the bag when you took it (whole $50s, at most the store's till). Pay $500 + loot: $500-$2,500.
//    `respawn`: one crew per store at a time, and a robbed store has nothing in the till for 15 minutes.
//  - Assassination contract (the broker, Elliot Crane, Rep 2): a fee for the hit, the target's briefcase as loot,
//    and a +25% bonus flag for the method the client asked for (melee, from a car, or no alarm). $5,000-$15,000.
//  - Car export order (the car exporter, Rosa Quintero, Rep 1-2): the order names a street model; the most it pays is
//    the order's share (10-25%) of that model's value in the 35.1 catalogue, worked out here so the server pays from
//    the same numbers. The loot is that pay scaled down for damage (whole $50s), capped by the server.
import { streetValue } from "../../vehicle-values.js";

export const PACK1_STEP = 50;   // every holdup and export loot is a whole $50s

// ---------------------------------------------------------------- store holdups
// the stores: 24/7 marts on the Neon Mile (the built map's convenience-store lots, found from `near`), each with its
// till (the most it gives up), the chance its clerk fights back, the stars the silent alarm brings as you step out, and
// how long the clerk takes to empty the till into the bag while you keep them covered
export const HOLDUP = Object.freeze({
  base: 500, respawn: 15, cooldown: 10, minTime: 30, maxTime: 600, xp: 150,
  aimR: 7.5, aimCone: 0.45, aimHold: 0.6,   // you cover the clerk: gun in hand, this close, facing them (rad), this long ago at most
  skyY: 400, skyStep: 12,                   // the stores' insides sit this high over their lots (above the robbery houses)
});
export const STORES = Object.freeze([
  { id: "hold-pike", name: "24/7 on Pike Row", near: [133.8, 105.4], till: 1500, fight: 0.2, stars: 1, fillSec: 9 },
  { id: "hold-arcade", name: "24/7 by the Arcade", near: [132.7, 133.0], till: 1200, fight: 0.15, stars: 1, fillSec: 8 },
  { id: "hold-eastgate", name: "Eastgate 24/7", near: [202.1, 70.3], till: 2000, fight: 0.35, stars: 2, fillSec: 12 },
].map((s) => Object.freeze({ ...s, near: Object.freeze(s.near) })));
export const storeById = (id) => STORES.find((s) => s.id === id) || null;

// ---------------------------------------------------------------- assassination contracts
// each contract: its fee (paid for the hit), the briefcase the target carries (loot, if a crew member picks it up),
// the method the client wants (+25%), the target (standing at a spot, or walking a route), and the bodyguards.
// `near`: a built place the target is found by (the map's site), `route`: offsets [dx, dz] from there to the street
// spots the target walks between (none: it stands). The run puts every spot on open ground by a road.
export const METHODS = Object.freeze({
  melee: "Up close: a melee weapon or your fists",
  car: "From a car: run them down or shoot from a vehicle",
  quiet: "No alarm: take the target before the guards know you're there",
});
export const CONTRACT = Object.freeze({ bonus: 0.25, minTime: 90, maxTime: 1200, cooldown: 25, payRange: Object.freeze([5000, 15000]), clearR: 60, fleeR: 150 });
export const CONTRACTS = Object.freeze([
  { id: "hit-ledger", name: "The Ledger Man", near: "plaza", route: null, method: "melee", fee: 5000, briefcase: 1000, guards: 2, xp: 500,
    target: "a crooked accountant who keeps the books for a rival crew",
    desc: "Elliot's client wants the accountant outside Central Plaza gone, quietly and up close. Two bodyguards stay at his side." },
  { id: "hit-courier", name: "The Night Courier", near: "hotel2", route: [[0, 0], [55, -20], [20, -70]], method: "car", fee: 8000, briefcase: 1000, guards: 2, xp: 700,
    target: "a courier boss who walks his rounds by Hotel Coraline",
    desc: "A courier boss walks his rounds near Hotel Coraline with two minders. The client wants it done from a car." },
  { id: "hit-harbour", name: "The Harbour Broker", near: "marina", route: [[0, 0], [-40, 30], [-75, -15]], method: "quiet", fee: 11000, briefcase: 1000, guards: 3, xp: 900,
    target: "a harbour broker who sells out his partners",
    desc: "A broker walks the marina road with three armed guards. Take him before they know you're there for the full bonus." },
].map((c) => Object.freeze({ ...c, route: c.route ? Object.freeze(c.route.map((r) => Object.freeze(r))) : null })));
export const contractById = (id) => CONTRACTS.find((c) => c.id === id) || null;

// ---------------------------------------------------------------- car export orders
// each order: the street model Rosa's buyer wants and the share of its 35.1 value the order pays. The pay is worked
// out from the shared catalogue (vehicle-values.js), so the server and the game agree; a scratch-free delivery pays it
// all, damage takes it down (exportCondition) to a quarter at worst; a wreck can't be delivered.
export const EXPORT = Object.freeze({ minTime: 60, maxTime: 1200, cooldown: 20, xp: 300, bayR: 4, gap: 8, stopSpeed: 3, near: Object.freeze([266, -258]),
  freeDamage: 5, perDamage: 0.015, floor: 0.25, shareRange: Object.freeze([0.1, 0.25]) });
export const EXPORT_ORDERS = Object.freeze([
  { id: "export-sedan", name: "Export order: a sedan", model: "sedan", share: 0.25, minRep: 1, bay: 1 },
  { id: "export-suv", name: "Export order: an SUV", model: "suv", share: 0.2, minRep: 1, bay: 2 },
  { id: "export-muscle", name: "Export order: a muscle car", model: "muscle", share: 0.15, minRep: 2, bay: 3 },
].map((o) => Object.freeze(o)));
export const orderById = (id) => EXPORT_ORDERS.find((o) => o.id === id) || null;
// the most an order pays: its share of the model's value, in whole $50s (down)
export function exportPay(model, share) {
  const q = streetValue(model);
  return q ? Math.floor((q.value * share) / PACK1_STEP) * PACK1_STEP : 0;
}
// share of the pay a car in this state earns (health 0-100): the first few points of damage are free, then each
// point costs 1.5% of the pay, never below a quarter; a wreck earns nothing
export function exportCondition(health, wreck = false) {
  if (wreck || !(health > 0)) return 0;
  const dmg = Math.max(0, 100 - Math.min(100, health));
  return dmg <= EXPORT.freeDamage ? 1 : Math.max(EXPORT.floor, 1 - (dmg - EXPORT.freeDamage) * EXPORT.perDamage);
}
// the loot an order reports for a delivered car: its pay x condition, whole $50s (down)
export const exportLoot = (order, health, wreck = false) =>
  Math.floor((exportPay(order.model, order.share) * exportCondition(health, wreck)) / PACK1_STEP) * PACK1_STEP;

// ---------------------------------------------------------------- the jobs (catalogue.js registers them)
const HOLDUP_MISSIONS = STORES.map((s) => ({
  id: s.id, name: `Holdup: ${s.name}`.slice(0, 40), contact: "boss", minRep: 1, minigame: s.id, start: s.id,
  crew: { min: 1, max: 2 },
  steps: [{ kind: "minigame", name: s.id, place: s.id, text: `Go to the ${s.name} and start the holdup at the door` }],
  payout: { min: HOLDUP.base, max: HOLDUP.base + s.till },
  limits: { minTime: HOLDUP.minTime, maxTime: HOLDUP.maxTime, maxLoot: s.till },
  lootStep: PACK1_STEP, respawn: HOLDUP.respawn, cooldown: HOLDUP.cooldown,
  risk: s.fight >= 0.3 ? "High" : "Medium", tags: ["Armed"], xp: HOLDUP.xp, tab: "Jobs", group: "Robberies",
  description: `Dez wants the till at the ${s.name}. Cover the clerk while they fill the bag, then lose the cops. ` +
    (s.fight >= 0.3 ? "This clerk keeps a shotgun under the counter." : "The clerk might try something."),
}));
const CONTRACT_MISSIONS = CONTRACTS.map((c) => ({
  id: c.id, name: c.name, contact: "broker", minRep: 2, minigame: c.id, start: c.id,
  crew: { min: 1, max: 4 },
  steps: [{ kind: "minigame", name: c.id, place: c.id, text: `Meet the broker's contact for ${c.name} and take the contract` }],
  payout: { min: c.fee, max: c.fee + c.briefcase },
  limits: { minTime: CONTRACT.minTime, maxTime: CONTRACT.maxTime, maxLoot: c.briefcase },
  lootStep: c.briefcase,
  bonuses: { [c.method]: CONTRACT.bonus },
  cooldown: CONTRACT.cooldown, risk: c.guards >= 3 ? "Extreme" : "High", tags: c.route ? ["Armed", "On the move"] : ["Armed"],
  xp: c.xp, tab: "Contracts", group: "Street jobs",
  description: `${c.desc} Bonus +25%: ${METHODS[c.method].toLowerCase()}.`,
}));
const EXPORT_MISSIONS = EXPORT_ORDERS.map((o) => {
  const pay = exportPay(o.model, o.share);
  return {
    id: o.id, name: o.name, contact: "exporter", minRep: o.minRep, minigame: o.id, start: o.id,
    crew: { min: 1, max: 2 },
    steps: [{ kind: "minigame", name: o.id, place: o.id, text: `Go to Rosa's export bay ${o.bay} at the docks and take the order` }],
    payout: { min: 0, max: pay },
    limits: { minTime: EXPORT.minTime, maxTime: EXPORT.maxTime, maxLoot: pay },
    lootStep: PACK1_STEP, cooldown: EXPORT.cooldown, risk: o.model === "muscle" ? "High" : "Medium", tags: ["Driving"],
    xp: EXPORT.xp, tab: "Side jobs", group: "Street jobs",
    description: `Rosa's buyer wants a ${o.model}, clean. Find one, parked or in traffic, and bring it to bay ${o.bay} at the docks. ` +
      `Pays ${Math.round(o.share * 100)}% of its value; damage costs you.`,
  };
});
export const PACK1_MISSIONS = Object.freeze([...HOLDUP_MISSIONS, ...CONTRACT_MISSIONS, ...EXPORT_MISSIONS].map((m) => Object.freeze(m)));
