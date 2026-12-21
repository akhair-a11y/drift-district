// Online plan 37.5: the finished co-op minigames as real missions (PLAN.md "Missions": "finished co-op work is hooked
// in, not redone"). Pure data, shared by the game and the server: no imports, so catalogue.js can import it at the
// top and register it after its own definitions (src/game/missions/catalogue.js).
//
// Each job names the activity it runs (`minigame`, the activity id from activity.js). Its one step is the minigame
// itself (`kind: "minigame"`): from the job board the step guides you to the start; starting the minigame at its own
// start point reserves the job for a signed-in player (engine.js minigame bridge). A win reports what the game
// measured as loot (marks brought in, waves held, bags delivered, at the rates below); the server caps it at
// limits.maxLoot, checks it's a whole number of lootStep and pays once. A loss fails the job (no pay). Guests play
// the minigames exactly as before, for fun and with the local wallet, and never call the API.

// what each minigame's measured result is worth as mission loot (crew total, before the crew bonus and the split)
export const JOB_LOOT = Object.freeze({
  // BOUNTY BOARD: per mark brought in alive (marks 1, 2, 3); a dead mark counts half; one that got away, nothing
  bounty: Object.freeze({ alive: Object.freeze([1000, 2500, 3500]), deadShare: 0.5 }),
  // LAST STAND: per wave held (a win holds all 8)
  holdout: Object.freeze({ perWave: 250 }),
  // the Meridian Job: per loot bag delivered to the safe spot (six in the vault)
  heist: Object.freeze({ perBag: 500 }),
});

// loot for a bounty run from its settled marks: [[bounty index, per-player pay, kind (1 alive, 2 dead, 0 got away)], ...]
export function bountyLoot(paid) {
  const L = JOB_LOOT.bounty, seen = new Set();
  let loot = 0;
  for (const row of Array.isArray(paid) ? paid : []) {
    const [b, , kind] = row || [];
    if (!Number.isInteger(b) || b < 0 || b >= L.alive.length || seen.has(b)) continue;
    seen.add(b);
    loot += kind === 1 ? L.alive[b] : kind === 2 ? Math.round(L.alive[b] * L.deadShare) : 0;
  }
  return loot;
}

export const EXISTING_MISSIONS = Object.freeze([
  {
    id: "bounty-board",
    name: "Bounty Board",
    contact: "bondsman",
    minRep: 1,
    minigame: "bounty",
    start: "bounty",
    crew: { min: 1, max: 4 },
    steps: [{ kind: "minigame", name: "bounty", place: "bounty", text: "Go to the Bail Bonds Office and start the Bounty Board" }],
    // PLAN.md bounty hunting: $3,000 - $10,000. $3,000 for clearing the board, plus each mark (alive pays double)
    payout: { min: 3000, max: 10000 },
    limits: { minTime: 120, maxTime: 1800, maxLoot: 7000 },
    lootStep: 250,
    cooldown: 15,
    risk: "High",
    tags: ["Armed", "On the move"],
    xp: 300,
    tab: "Jobs",
    group: "Bounties",
    description: "Walt has three skips who missed their court dates. Track each one down, wound them until they give up and bring them in. Alive pays double.",
  },
  {
    id: "last-stand",
    name: "Last Stand",
    contact: "boss",
    minRep: 1,
    minigame: "holdout",
    start: "holdout",
    crew: { min: 1, max: 4 },
    steps: [{ kind: "minigame", name: "holdout", place: "holdout", text: "Go to Fort Halcyon and start Last Stand" }],
    // in line with its old $3,000 prize: $2,000 plus $250 a wave held (8 waves: $4,000)
    payout: { min: 2000, max: 4000 },
    limits: { minTime: 180, maxTime: 2400, maxLoot: 2000 },
    lootStep: 250,
    cooldown: 10,
    risk: "High",
    tags: ["Armed"],
    xp: 250,
    tab: "Jobs",
    group: "Turf",
    description: "Dez needs Fort Halcyon held. Armed crews come in waves: keep someone on the mast and hold all eight.",
  },
  {
    id: "meridian-job",
    name: "The Meridian Job",
    contact: "fixer",
    minRep: 1,
    minigame: "heist",
    start: "heist",
    crew: { min: 1, max: 4 },
    steps: [{ kind: "minigame", name: "heist", place: "heist", text: "Go to the Meridian Trust lot and start the Meridian Job" }],
    // in line with its old $5,000 prize: $2,000 plus $500 a bag delivered (all six: $5,000)
    payout: { min: 2000, max: 5000 },
    limits: { minTime: 90, maxTime: 1200, maxLoot: 3000 },
    lootStep: 500,
    cooldown: 20,
    risk: "High",
    tags: ["Armed", "Driving"],
    xp: 400,
    tab: "Jobs",
    group: "Heists",
    description: "Nadia has the Meridian Trust vault mapped. Drill it, grab the bags and drive them to the safe spot before the police close in.",
  },
]);
