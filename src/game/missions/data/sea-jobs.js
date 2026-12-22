// Online plan 41.8-41.11 (PLAN.md "Sea heists and islands"): the eight sea heists as real jobs on the job board.
// Pure data, shared by the game (missions/sea-jobs.js builds the runs) and the server (worker/missions.js checks and
// pays through catalogue.js). No imports.
//
// Eight crew heists (2-4 players, crew only), each one activity of the job's own id, so the 37.5 minigame bridge
// (missions/engine.js) reserves it for a signed-in leader, invites the crew by account name and pays once through the
// server when the run is won. Guests play every one for fun, solo or with friends: no pay and no API call.
//  - Gull Rock Cache (the smuggler, 41.8): the sea cave under Gull Rock. One swims in and hauls three crates out to the
//    boat the other holds at the cave mouth; the lookout at the lamp switch goes first; the smugglers' skiff comes.
//  - Deep Ledger (the smuggler, 41.8): the wreck's strongroom 20 m down. The diver cuts it open while the tender keeps
//    the air tanks coming down the line; the rival salvage crew's divers come down; the tender winches the cage up.
//  - The Anchorage Job (the smuggler): the superyacht at the Anchorage. A waiter's uniform from the caterer gets one of
//    you aboard at the stern; the other climbs the anchor chain, loops the cameras and cuts the power in the engine
//    room; the safe-room door opens only with the handle and the relay at the same moment; escape by sea.
//  - Iron Tide (the broker): the freighter. One reads the manifest on the bridge and calls the container code, the other
//    finds the row and runs the deck crane onto the work barge while guards close in from bow and stern.
//  - The Lucky Current (the broker): the floating casino. One plays the manager's table and lifts his keycard, the other
//    boards from below for the crew card; two keycards at once open the cash cage; fight off to the boats.
//  - Saltpan Rig (the smuggler): land the job helicopter on the rig. One runs the server download while the other holds
//    the helipad and the boat landing against guard waves; everyone back aboard and fly out.
//  - Kingfisher Island (the smuggler, 41.11, night only): steal the quiet launch, copy the guard rotation at the radio
//    mast and plant the charge on the generator; then one blacks the compound out and covers from a tower while the
//    other crosses and goes down to the vault; the breaker outside and the panel inside together; out by sea or air.
//  - Westwater Cut (the smuggler): the cash barge down the city channel. One drops onto it from a bridge and throws the
//    bags overboard; the other follows in a speedboat and fishes them out; lose the police and meet at the drop.
// Two people do different jobs at once (41.7 two-person.js): with one player (a guest, or a crew member gone) the same
// person does both halves, slower (two-person.js's fallback). A third and fourth player fight.
//
// Pay (the server decides): base = the job's fee + the run's loot, capped at the job's max, x1.1 when the target was
// scouted first (flag `scouted`), then +25% per extra crew member and the crew split (crew-rules.js). The loot is the
// run's main prize (rolled from the run's own seed, in whole $500s) plus the optional extra ($2,000). The fee and max
// are set so the scouted total stays inside the PLAN's range (the barge has no scouting: its max is the range's top).

export const SEA_JOB_RULES = Object.freeze({
  lootStep: 500,
  extra: 2000,            // the optional extra loot on each job
  scoutRate: 0.1,         // +10% with the target scouted first (41.7 SCOUT_BONUS_RATE)
  cooldown: 60,           // real minutes (the catalogue's maximum; the PLAN's 2 hours is over the job format's cap)
  minTime: 180, maxTime: 1800,
  scoutNear: 45, scoutFar: 200, scoutSec: 4,   // scouting: hold within this band of the target (slow) this long
  escapeR: 250,           // the ships and the rig: every crew member this far from the target
  soloSlow: 0.55,         // one player doing a two-person job: holds run at this pace (two-person.js)
});

// the PLAN's ranges; payout.max = the range's top / 1.1 (scouted stays inside it), down to whole $500s
const top = (hi) => Math.floor(hi / (1 + SEA_JOB_RULES.scoutRate) / SEA_JOB_RULES.lootStep) * SEA_JOB_RULES.lootStep;

// where: the start circle near `start` (on the quay, the job boat beside it; or by the heliport `base`), the target at
// `at` (world x, z: the Anchorage's moorings, the Saltpan Rig, the Westwater Cut). roles: [A, B] for the tracker.
export const SEA_JOBS = Object.freeze([
  // 41.8 (the first two, G-41-8's data/sea-1.js: the same ranges, roles and contact; the gate checks they match): Gull
  // Rock (isles/gull-rock.js) and the wreck (isles/wreck.js), in the world (isles/isle-world.js); the run holds its place
  { id: "gull-rock-cache", part: "41.8", name: "Gull Rock Cache", contact: "smuggler", minRep: 3, range: [20000, 35000], xp: 1500, risk: "High",
    cache: "gull-rock", start: [-400, 280], ride: "speed", roles: ["Cave swimmer", "Boat overwatch"], crates: 3, extraName: "the brass compass case",
    desc: "Smugglers keep a cache in the sea cave under Gull Rock's lighthouse. One of you swims in and hauls the crates out; the other holds the boat at the cave mouth, takes out the lookout at the lamp switch and fights off their skiff." },
  { id: "deep-ledger", part: "41.8", name: "Deep Ledger", contact: "smuggler", minRep: 3, range: [30000, 50000], xp: 1900, risk: "High",
    dive: "wreck", start: [-300, 290], ride: "cruiser", roles: ["Strongroom diver", "Surface tender"], extraName: "the sealed deck chronometer",
    desc: "A sunken freighter 20 m down still has its strongroom shut. The diver cuts it open while the air runs down; the tender sends tanks down the line, fights off the rival salvage crew and winches the heavy cage up." },
  { id: "anchorage-job", part: "41.9", name: "The Anchorage Job", contact: "smuggler", minRep: 4, range: [50000, 80000], xp: 2600, risk: "Extreme",
    vessel: "superyacht", start: [260, 260], ride: "speed", roles: ["Waiter", "Climber"], extraName: "the antique compass",
    desc: "A collector's superyacht sits at the Anchorage with a safe nobody's supposed to know about. One of you serves drinks, the other comes up the anchor chain." },
  { id: "iron-tide", part: "41.9", name: "Iron Tide", contact: "broker", minRep: 4, range: [60000, 90000], xp: 2800, risk: "Extreme",
    vessel: "freighter", start: [311, 205], ride: "cruiser", roles: ["Spotter", "Crane operator"], extraName: "the sealed dispatch bag",
    desc: "Elliot's client wants one container off the freighter at the Anchorage. Bring the work barge alongside, read the manifest, lift the right box." },
  { id: "lucky-current", part: "41.9", name: "The Lucky Current", contact: "broker", minRep: 5, range: [70000, 110000], xp: 3200, risk: "Extreme",
    vessel: "casino_boat", start: [321, 169], ride: "speed", roles: ["Player", "Diver"], extraName: "the high-limit chips",
    desc: "The floating casino's cash cage takes two keycards at once: the manager's, from his own table, and the crew's, from below the waterline." },
  { id: "saltpan-rig", part: "41.10", name: "Saltpan Rig", contact: "smuggler", minRep: 4, range: [60000, 100000], xp: 3000, risk: "Extreme",
    rig: "saltpan", base: "hp-docks", off: [-26, 30], boats: [330, 40], roles: ["Hacker", "Defender"], extraName: "the drive in the crane cab",
    desc: "Iko wants what's on the rig's servers. Land on the helipad, run the download, hold off the guard boats, fly out with it." },
  { id: "westwater-cut", part: "41.10", name: "Westwater Cut", contact: "smuggler", minRep: 3, range: [35000, 60000], xp: 2000, risk: "High",
    barge: "cut", start: [-232, -84], ride: "speed", noScout: true, roles: ["Jumper", "Boat"], bags: 3, extraName: "the strongbox",
    desc: "A cash barge runs down the Westwater Cut to the sea. Drop onto it from a bridge, throw the bags over the side, fish them out, lose the police." },
  // 41.11 (the big one): the island in the world (isles/isle-world.js); night only: the start circle opens 8 PM - 5:30 AM
  // on the game's clock (the browser's: the server can't check it, so night is no pay flag here). Three preps in the run.
  { id: "kingfisher-island", part: "41.11", name: "Kingfisher Island", contact: "smuggler", minRep: 5, range: [120000, 200000], xp: 5000, risk: "Extreme",
    isle: "kingfisher", night: true, start: [352, 108], ride: "speed", roles: ["Sniper", "Runner"], extraName: "the gold-leaf ledger",
    desc: "A compound on Kingfisher Island keeps a vault under the mansion. Steal a quiet launch, copy the guard rotation, rig the generator; at night one of you blacks it out and covers from a tower while the other goes down for the vault." },
].map((j) => Object.freeze({ ...j, range: Object.freeze(j.range), roles: Object.freeze(j.roles), start: j.start ? Object.freeze(j.start) : undefined,
  off: j.off ? Object.freeze(j.off) : undefined, boats: j.boats ? Object.freeze(j.boats) : undefined, fee: j.range[0],
  max: j.noScout ? j.range[1] : top(j.range[1]) })));   // (the barge has no scouting: its max is the range's top)
export const seaJobById = (id) => SEA_JOBS.find((j) => j.id === id) || null;
export const seaMaxLoot = (j) => j.max - j.fee;

// the run's main prize (above the fee), from the run's own seed: whole $500s, leaving room for the extra
export function seaMainPrize(j, roll) {
  const span = Math.max(0, seaMaxLoot(j) - SEA_JOB_RULES.extra), step = SEA_JOB_RULES.lootStep;
  const r = Math.min(0.999999, Math.max(0, Number(roll) || 0));
  return Math.floor((span * r) / step) * step;
}
// the loot a won run reports: the main prize + the extra if taken (whole $500s, never over the cap)
export const seaLoot = (j, main, extra) => Math.min(seaMaxLoot(j), Math.max(0, Math.floor((Number(main) || 0) / SEA_JOB_RULES.lootStep) * SEA_JOB_RULES.lootStep) + (extra ? SEA_JOB_RULES.extra : 0));

// The steps every run shows on the objective tracker (40.6). The runs (sea-jobs.js) give each player their own role's
// list and point each step at the place; these are the board's guidance before the run starts.
const STEPS = {
  "gull-rock-cache": ["Scout Gull Rock from the water (optional, +10%)", "Bring the boat round to the sea cave's mouth",
    "Swim into the cave; take out the lookout at the lamp switch", "Haul the three crates out to the boat", "Fight off the smugglers' skiff",
    "Escape: get 250 m clear of Gull Rock"],
  "deep-ledger": ["Scout the wreck's buoy from a boat (optional, +10%)", "Moor the salvage boat over the wreck", "Dive to the strongroom; rig the air line",
    "Cut the strongroom open while the tanks come down", "Fight off the rival salvage crew", "Winch the heavy cage up", "Escape: get 250 m clear of the wreck"],
  "anchorage-job": ["Scout the yacht from a boat (optional, +10%)", "Collect the waiter uniform from the caterer", "Get aboard the yacht",
    "Loop the cameras and cut the power", "Open the safe room together", "Empty the safe", "Escape: get 250 m clear of the yacht"],
  "iron-tide": ["Scout the freighter (optional, +10%)", "Bring the work barge alongside the freighter", "Get aboard the freighter",
    "Read the manifest and find the container", "Run the crane while the guards close in", "Sail the barge 250 m clear"],
  "lucky-current": ["Scout the casino boat (optional, +10%)", "Pick up the invitation at the pier kiosk", "Get aboard the casino boat",
    "Lift the manager's card and the crew card", "Swipe both keycards at once", "Empty the cash cage", "Fight off and get 250 m clear"],
  "saltpan-rig": ["Scout the rig from the air (optional, +10%)", "Land on the rig's helipad", "Run the download and hold the rig",
    "Everyone back in the helicopter", "Fly 250 m clear of the rig"],
  "kingfisher-island": ["Scout the compound from the water (optional, +10%)", "Steal the quiet launch at the boatyard",
    "Copy the guard rotation and plant the charge on the generator", "Black out the compound", "Cover from a tower while the runner crosses",
    "Throw the breaker and press the vault panel together", "Empty the vault", "Escape by sea or in the island's helicopter"],
  "westwater-cut": ["Get to the bridge over the cut", "Drop onto the cash barge", "Throw the bags overboard and fish them out",
    "Lose the police", "Meet at the drop point"],
};
export const seaSteps = (id) => STEPS[id] || [];

// ---------------------------------------------------------------- the jobs (catalogue.js registers them)
const usd = (n) => "$" + n.toLocaleString("en-US");
export const SEA_JOBS_MISSIONS = Object.freeze(SEA_JOBS.map((j) => Object.freeze({
  id: j.id, name: j.name, contact: j.contact, minRep: j.minRep, minigame: j.id, start: j.id,
  crew: { min: 2, max: 4 }, crewOnly: true, heist: true,
  steps: [{ kind: "minigame", name: j.id, place: j.id, text: `Meet the crew at the start of ${j.name}` }],
  objectives: { title: j.name, steps: seaSteps(j.id).map((text, i) => (i ? { text } : { text, place: j.id })) },
  payout: { min: j.fee, max: j.max },
  limits: { minTime: SEA_JOB_RULES.minTime, maxTime: SEA_JOB_RULES.maxTime, maxLoot: seaMaxLoot(j) },
  lootStep: SEA_JOB_RULES.lootStep, bonuses: j.noScout ? {} : { scouted: SEA_JOB_RULES.scoutRate }, cooldown: SEA_JOB_RULES.cooldown,
  risk: j.risk, tags: j.rig ? ["Armed", "Air"] : j.cache || j.dive ? ["Armed", "Boat", "Stealth"] : ["Armed", "Boat"], xp: j.xp, tab: "Jobs", group: "Heists",
  description: `${j.desc} Crew of 2-4.${j.night ? " Night only (8 PM - 5:30 AM)." : ""} ${usd(j.range[0])}-${usd(j.range[1])}${j.noScout ? "" : " with the target scouted first"}.`,
})));
