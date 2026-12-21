// Online plan 38.6: the rest of the target houses (PLAN.md "Missions": "Target houses (for robberies)": 20-30 in all).
// Eighteen more houses on top of 37.3's six (data/houses-1.js), so 24 in all. Pure data, shared by the game
// (src/game/missions/robbery.js builds every house, its interior and the run from houses-1.js and this list) and the
// server (worker/missions.js pays them through catalogue.js). It only imports houses-1.js (pure data too).
//
// Same tiers, loot, bonuses (scouted +10%, night +20%, the night once per 12 real minutes per leader), respawn and
// carry rules as 37.3; what's new here: the job's contact. The fixer (Nadia Voss) and the broker (Elliot Crane) both
// sell house jobs now, each tier from both, Rep 1/2/3 with that contact by tier (low/mid/high).
// Plots: like 37.3, each house names the plot types it may take and a point on the redeveloped map it is nearest to;
// robbery.js picks, in order (37.3's six first), the nearest free Sunset Heights plot of those types that no buyable
// home (property-data.js) and no other house uses. Every `near` here is a free plot's own centre, clear of the other
// jobs' places (check:daily checks the start circles against every other activity place).
import { HOUSE_RESPAWN, LOOT_STEP, NIGHT_EVERY, ROBBERY_BONUS, ROBBERY_TIERS } from "./houses-1.js";

const H = (id, name, tier, contact, near, types) => ({ id, name, tier, contact, near, types });
export const HOUSES_2 = Object.freeze([
  // low: cottages, a townhouse and small houses, nobody home (Rep 1)
  H("rob-ashgrove", "Ashgrove Lane cottage", "low", "broker", [-156, 119], ["cottage"]),
  H("rob-pell", "Pell Street cottage", "low", "fixer", [-309, 158], ["cottage"]),
  H("rob-orchard", "Orchard End cottage", "low", "broker", [-249, 248], ["cottage"]),
  H("rob-kestrel", "Kestrel Row house", "low", "fixer", [-110, 158], ["house"]),
  H("rob-dunmore", "Dunmore Terrace house", "low", "broker", [-166, 192], ["house"]),
  H("rob-wicker", "Wicker Lane townhouse", "low", "fixer", [-96, 135], ["townrow"]),
  // mid: two guards (Rep 2)
  H("rob-halcyon", "Halcyon Drive house", "mid", "broker", [13, 234], ["house"]),
  H("rob-brannock", "Brannock Street house", "mid", "fixer", [-155, 245], ["house"]),
  H("rob-fenwick", "Fenwick Avenue house", "mid", "broker", [-274, 219], ["house"]),
  H("rob-marlowe", "Marlowe Place house", "mid", "fixer", [-252, 80], ["house"]),
  H("rob-tamsin", "Tamsin Road house", "mid", "broker", [-20, 205], ["house"]),
  H("rob-quarry", "Quarry Hill house", "mid", "fixer", [-212, 163], ["house"]),
  H("rob-selby", "Selby Row house", "mid", "broker", [-231, 87], ["house"]),
  // high: a guard team and a back-room safe (Rep 3)
  H("rob-ravens", "Ravenscourt house", "high", "fixer", [-296, 124], ["house"]),
  H("rob-hollis", "Hollis Park house", "high", "broker", [-241, 142], ["house"]),
  H("rob-juniper", "Juniper Ridge house", "high", "fixer", [-274, 69], ["house"]),
  H("rob-thornbury", "Thornbury house", "high", "broker", [-175, 250], ["house"]),
  H("rob-glenmere", "Glenmere house", "high", "fixer", [-212, 209], ["house"]),
].map((h) => Object.freeze({ ...h, near: Object.freeze(h.near), types: Object.freeze(h.types) })));
export const house2ById = (id) => HOUSES_2.find((h) => h.id === id) || null;

// who sells the job, as the run's blurb names them
export const HOUSE_CONTACT_NAME = Object.freeze({ fixer: "Nadia Voss", broker: "Elliot Crane" });
const DESC = {
  fixer: {
    low: "Nadia says nobody's home most days. Pick the lock or a window, cut the alarm, empty the drawers and the safe.",
    mid: "Two guards on Nadia's tip. Scout it, slip in, cut the alarm inside 30 seconds and take what you can carry.",
    high: "Nadia's best lead: a guard team and a back-room safe. Stealth pays; going loud brings the police in a minute.",
  },
  broker: {
    low: "One of Elliot's clients wants something out of this place. Quiet house, simple alarm, a small safe.",
    mid: "Elliot's client says two guards walk the rooms. Look in first, cut the alarm, carry out what fits.",
    high: "A client of Elliot's wants this house cleaned out. Guards inside, a heavy safe, the police a minute out if it goes loud.",
  },
};
// one mission per house, the same shape as 37.3's (catalogue.js registers them; worker/missions.js pays them)
export const HOUSES2_MISSIONS = Object.freeze(HOUSES_2.map((h) => {
  const T = ROBBERY_TIERS[h.tier];
  return Object.freeze({
    id: h.id,
    name: h.name,
    contact: h.contact,
    minRep: T.minRep,
    minigame: h.id,   // the run is an activity of the same id (robbery.js); 37.5's bridge reserves and pays it
    start: h.id,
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
    description: DESC[h.contact][h.tier],
  });
}));
