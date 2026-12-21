// Online plan 37.3: house robbery, the first six target houses (PLAN.md "Missions": "House robbery, in detail";
// "Target houses (for robberies)"). Pure data, shared by the game (src/game/missions/robbery.js builds the houses,
// their interiors and the run) and the server (worker/missions.js checks and pays through catalogue.js): no imports.
//
// Each house is one real job from the fixer (Nadia Voss). Its loot is what the crew takes out: cash from drawers,
// lockers and the safe, plus the valuables sold at the fence (src/game/fence.js), all reported as one mission's loot
// (capped at limits.maxLoot, whole multiples of lootStep). Bonus flags: `scouted` (looked through a window first,
// +10%) and `night` (game clock 20:00-05:30 when the run starts, +20%; the server can't see the game clock, so it
// takes the night flag at most once every `flagEvery.night` real minutes per leader). `respawn`: the house is the
// crew's while the job runs (nobody else can start it) and its loot comes back an hour after it's robbed.
// Houses stand on Sunset Heights plots that stage 29.2 built and that no buyable home (property-data.js) uses: each
// house names the plot types it may take and a point it is nearest to (robbery.js picks the plot, the door and the
// window spot from the built world, like property-data.js resolveDoors does).

// per tier: pay per crew before the crew bonus, reputation needed with the fixer, guards (before crew scaling and
// the night), seconds to pick the door's lock, the interior's size (m), times and cooldowns
export const ROBBERY_TIERS = Object.freeze({
  low: Object.freeze({ label: "Low", payout: Object.freeze({ min: 3000, max: 6000 }), minRep: 1, guards: 0, lockSec: 5, drillSec: 14,
    size: Object.freeze([12, 9]), minTime: 60, maxTime: 900, cooldown: 20, risk: "Medium", xp: 300 }),
  mid: Object.freeze({ label: "Mid", payout: Object.freeze({ min: 6000, max: 12000 }), minRep: 2, guards: 2, lockSec: 7, drillSec: 18,
    size: Object.freeze([16, 11]), minTime: 90, maxTime: 1200, cooldown: 30, risk: "High", xp: 600 }),
  high: Object.freeze({ label: "High", payout: Object.freeze({ min: 12000, max: 19000 }), minRep: 3, guards: 3, lockSec: 9, drillSec: 22,
    size: Object.freeze([20, 13]), minTime: 120, maxTime: 1500, cooldown: 45, risk: "Extreme", xp: 1000 }),
});
// PLAN.md: scouting adds 10%, night robberies pay 20% more. With both, the top house pays $19,000 x 1.3 = $24,700,
// inside the plan's $3,000-$25,000 (per crew, before the crew bonus)
export const ROBBERY_BONUS = Object.freeze({ scouted: 0.1, night: 0.2 });
export const ROBBERY_PAY_RANGE = Object.freeze([3000, 25000]);
export const NIGHT_EVERY = 12;      // real minutes: a game night comes round about every 16 (32.2 world clock)
export const HOUSE_RESPAWN = 60;    // real minutes until a robbed house has loot again
export const LOOT_STEP = 50;        // every cash pile and valuable is a whole $50s
export const CARRY_KG = 24;         // what one player can carry out (valuables have weight; carrying slows you)

// the six houses: `near` is a point on the built map (Sunset Heights), `types` the plot types it may use
export const HOUSES = Object.freeze([
  { id: "rob-linden", name: "Linden Way cottage", tier: "low", near: [-7, 196], types: ["cottage"] },
  { id: "rob-birch", name: "Birch Row cottage", tier: "low", near: [-143, 226], types: ["cottage"] },
  { id: "rob-harlow", name: "Harlow Street house", tier: "mid", near: [-113, 205], types: ["house"] },
  { id: "rob-westbrook", name: "Westbrook house", tier: "mid", near: [-288, 105], types: ["house"] },
  { id: "rob-sable", name: "Sable Court house", tier: "high", near: [-248, 175], types: ["home", "homeL", "house"] },
  { id: "rob-carver", name: "Carver Hill house", tier: "high", near: [-163, 104], types: ["house", "home", "homeL"] },
].map((h) => Object.freeze({ ...h, near: Object.freeze(h.near), types: Object.freeze(h.types) })));
export const houseById = (id) => HOUSES.find((h) => h.id === id) || null;

// what a house holds: cash piles (drawers, lockers), valuables (weight in kg, sold at the fence) and the safe.
// Shares of the tier's loot: the safe 45%, the valuables 35%, the cash piles 20%; each a whole $50s; the sum is
// exactly the tier's maxLoot (payout.max - payout.min), so a crew that takes everything gets the top pay.
const ITEMS = {
  low: { cash: ["drawer", "drawer", "locker"], valuables: [["tv", "Television", 12, 0.55], ["painting", "Painting", 8, 0.45]] },
  mid: { cash: ["drawer", "drawer", "locker", "drawer"], valuables: [["tv", "Television", 12, 0.3], ["painting", "Painting", 8, 0.3], ["jewels", "Jewellery box", 2, 0.4]] },
  high: { cash: ["drawer", "drawer", "locker", "locker", "drawer"], valuables: [["painting", "Painting", 8, 0.25], ["gold", "Gold bars", 10, 0.35], ["jewels", "Jewellery box", 2, 0.2], ["laptop", "Laptop", 3, 0.2]] },
};
const r50 = (v) => Math.round(v / LOOT_STEP) * LOOT_STEP;
// [{ kind: "cash" | "valuable" | "safe", what, name, value, kg, code? }] in the order the interior places them
export function houseLoot(tier) {
  const T = ROBBERY_TIERS[tier], I = ITEMS[tier];
  const total = T.payout.max - T.payout.min, out = [];
  const cashAll = r50(total * 0.2), valAll = r50(total * 0.35);
  I.cash.forEach((what, k) => {
    const v = k === I.cash.length - 1 ? cashAll - out.reduce((s, o) => s + o.value, 0) : r50(cashAll / I.cash.length);
    out.push({ kind: "cash", what, name: what === "locker" ? "Locker" : "Drawers", value: v, kg: 0, code: k === 1 });   // the second drawer holds the safe's code
  });
  let given = 0;
  I.valuables.forEach(([what, name, kg, share], k) => {
    const v = k === I.valuables.length - 1 ? valAll - given : r50(valAll * share);
    given += v;
    out.push({ kind: "valuable", what, name, value: v, kg });
  });
  out.push({ kind: "safe", what: "safe", name: "Safe", value: total - out.reduce((s, o) => s + o.value, 0), kg: 0 });
  return out;
}

const DESC = {
  low: "A quiet cottage, nobody home most days. Pick the lock or a window, cut the alarm, empty the drawers and the safe.",
  mid: "Two guards on the property. Scout it, slip in, cut the alarm inside 30 seconds and take what you can carry.",
  high: "A well-kept house with a guard team and a back-room safe. Stealth pays; going loud brings the police in a minute.",
};
// one mission per house (catalogue.js registers them; worker/missions.js pays them)
export const ROBBERY_MISSIONS = Object.freeze(HOUSES.map((h) => {
  const T = ROBBERY_TIERS[h.tier];
  return Object.freeze({
    id: h.id,
    name: h.name,
    contact: "fixer",
    minRep: T.minRep,
    minigame: h.id,   // the run is an activity of the same id (robbery.js); 37.5's bridge reserves and pays it
    start: h.id,      // its place: the front door (robbery.js defines it on the built map)
    crew: { min: 1, max: 4 },
    steps: [{ kind: "minigame", name: h.id, place: h.id, text: `Go to the ${h.name} and start the job at the front door` }],
    payout: { min: T.payout.min, max: T.payout.max },
    limits: { minTime: T.minTime, maxTime: T.maxTime, maxLoot: T.payout.max - T.payout.min },
    lootStep: LOOT_STEP,
    bonuses: { ...ROBBERY_BONUS },
    flagEvery: { night: NIGHT_EVERY },
    respawn: HOUSE_RESPAWN,
    cooldown: T.cooldown,
    risk: T.risk,
    tags: T.guards ? ["Stealth", "Armed"] : ["Stealth"],
    xp: T.xp,
    tab: "Jobs",
    group: "Robberies",
    description: DESC[h.tier],
  });
}));
