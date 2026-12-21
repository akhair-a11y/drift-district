// Online plan 38.5: getaway driver, street races for cash, side jobs (PLAN.md "Missions": "Getaway driver: wait outside
// an NPC robbery, then lose the cops ($2,000-$6,000)", "Street race for cash: buy-in races; the winner takes the pot
// (players) or a set prize (NPCs) ($1,000-$10,000)", "Side jobs: taxi, ambulance, firefighter, vigilante (police
// scanner) ($200-$1,000 per run)").
// Pure data, shared by the game (src/game/missions/side-jobs.js, src/game/28-race-flow.js) and the server
// (worker/missions.js through catalogue.js, worker/prizes.js, worker/race-pots.js). No imports.
//
// Who pays what (the server decides every amount):
//  - Getaway driver: a real job (37.1 engine) run by an activity of the job's own id, so the 37.5 minigame bridge
//    reserves it for a signed-in player and the server pays once through /api/mission/finish. Pay: the job's base +
//    loot, loot = the job's top-up x (half for time, half for the car's condition), whole $50s, capped by the server.
//  - Side jobs: each finished run asks the server for one prize (/api/prize, worker/prizes.js) of its service and tier
//    ("sj-taxi-2"); the amount is the table's, a run id pays once, and the side-job group can't pay again sooner than
//    the quickest real run of that tier (the prize `gap`), so a typed-in claim earns at most what driving would.
//  - Street races against NPCs (a solo grid with the three AI rivals): a won race asks one prize by its length
//    ("race-ai-1", "race-ai-3", "race-ai-5").
//  - Street races between players: an optional buy-in (the organizer picks it in the lobby); every signed-in racer
//    who readies pays it into a pot the server holds (worker/race-pots.js); the first paid racer across the line takes
//    the pot, if every paid racer's own report agrees; otherwise, or if the race is cancelled, everyone gets their
//    buy-in back.

export const JOB_STEP = 50;   // getaway loot is whole $50s

// ---------------------------------------------------------------- getaway driver
// the fixer's crew robs a place; you wait outside in a car (yours or one you took), the crew comes out when the timer
// says and runs to your car, the alarm brings the stars, you lose the cops and drop the crew at the safehouse.
// meet: where the job starts (the start circle), pickup: outside the place they rob, safe: the safehouse. Each is a
// built place (WORLD.sites id) the run snaps to the nearest open curb by a road.
export const GETAWAY = Object.freeze({
  minTime: 75, maxTime: 900, cooldown: 15, xp: 350,
  wait: Object.freeze([45, 70]),   // seconds from the start until the crew comes out (seeded per run)
  window: 25,                      // seconds they wait outside for you before the cops get them
  crew: 3, pickR: 22,              // robbers; they run to your car when it's this close and stopped
  boardR: 2.6, dropR: 9, stopSpeed: 3,
  par: 90, slow: 240,              // seconds from the pickup to the drop for full time pay; zero time pay this much later
  freeDamage: 5, perDamage: 0.015, // condition: the first 5 points free, then 1.5% a point
});
export const GETAWAYS = Object.freeze([
  { id: "getaway-casino", name: "Getaway: the Lucky Seven cage", meet: "parking", pickup: "casino", safe: "skatepark", stars: 2, minRep: 1,
    payout: Object.freeze({ min: 2000, max: 4500 }), xp: 350,
    desc: "Nadia's crew is hitting the cashier's cage at the casino. Be outside when they come out, lose the cops, drop them at the skate park lot." },
  { id: "getaway-bank", name: "Getaway: the Ledger Street bank", meet: "automall", pickup: "bank", safe: "freight", stars: 3, minRep: 2,
    payout: Object.freeze({ min: 2500, max: 6000 }), xp: 500,
    desc: "A four-minute bank job downtown. The crew needs a driver who can shake three stars and get them to the freight yard." },
].map((g) => Object.freeze(g)));
export const getawayById = (id) => GETAWAYS.find((g) => g.id === id) || null;
export const getawayTop = (g) => g.payout.max - g.payout.min;   // the most the loot can be (limits.maxLoot)
// condition 0-1 of the getaway car (health 0-100); a wreck is 0
export function getawayCondition(health, wreck = false) {
  if (wreck || !(health > 0)) return 0;
  const dmg = Math.max(0, 100 - Math.min(100, health));
  return dmg <= GETAWAY.freeDamage ? 1 : Math.max(0, 1 - (dmg - GETAWAY.freeDamage) * GETAWAY.perDamage);
}
// time 0-1: full up to `par` seconds from the pickup to the drop, down to 0 at par + slow
export const getawayTime = (sec) => Math.max(0, Math.min(1, 1 - (Math.max(0, sec) - GETAWAY.par) / GETAWAY.slow));
// the loot a delivered crew reports: the job's top-up x (half time, half condition), whole $50s (down)
export const getawayLoot = (g, sec, health, wreck = false) =>
  Math.floor((getawayTop(g) * (0.5 * getawayTime(sec) + 0.5 * getawayCondition(health, wreck))) / JOB_STEP) * JOB_STEP;

const GETAWAY_MISSIONS = GETAWAYS.map((g) => ({
  id: g.id, name: g.name, contact: "fixer", minRep: g.minRep, minigame: g.id, start: g.id,
  crew: { min: 1, max: 1 },
  steps: [{ kind: "minigame", name: g.id, place: g.id, text: "Meet Nadia's contact, then wait outside the job in a car" }],
  payout: { min: g.payout.min, max: g.payout.max },
  limits: { minTime: GETAWAY.minTime, maxTime: GETAWAY.maxTime, maxLoot: getawayTop(g) },
  lootStep: JOB_STEP, cooldown: GETAWAY.cooldown, risk: g.stars >= 3 ? "High" : "Medium", tags: ["Driving", "On the move"],
  xp: g.xp, tab: "Jobs", group: "Street jobs",
  description: `${g.desc} ${g.stars} stars. Pay $${g.payout.min.toLocaleString("en-US")}-$${g.payout.max.toLocaleString("en-US")}: faster and cleaner pays more.`,
}));
export const JOBS_MISSIONS = Object.freeze(GETAWAY_MISSIONS.map((m) => Object.freeze(m)));

// ---------------------------------------------------------------- side jobs (one prize per finished run)
// tiers: [amount, gap seconds]. The gap is the quickest a real run of that tier takes, start to finish (a run starts
// with a 5 s countdown); all side jobs share one group, so one player's side-job pay is paced like one player driving.
// The run picks its tier from what it asks of you (the fare's distance, how far the patient is, how many fires, how
// fast the suspect's car is) and asks the server for that tier's prize; the server never takes an amount.
export const SIDE_GROUP = "sidejob";
export const SIDE_JOBS = Object.freeze({
  taxi: Object.freeze({ name: "TAXI", tiers: [[500, 35], [750, 50], [1000, 70]], by: [450, 750] }),        // fare distance (m)
  ambulance: Object.freeze({ name: "AMBULANCE", tiers: [[500, 35], [750, 50], [1000, 70]], by: [300, 500] }),   // patient's distance from the clinic (m)
  fire: Object.freeze({ name: "FIREFIGHTER", tiers: [[500, 30], [750, 40], [1000, 50]], by: [2, 3] }),         // fires to put out
  vigilante: Object.freeze({ name: "VIGILANTE", tiers: [[500, 25], [750, 35], [1000, 45]], by: [2, 3] }),     // suspect level
});
export const SIDE_IDS = Object.freeze(Object.keys(SIDE_JOBS));
export const sideKind = (svc, tier) => `sj-${svc}-${tier}`;
// tier 1-3 of a measure against a service's `by` thresholds
export function sideTier(svc, measure) {
  const S = SIDE_JOBS[svc];
  if (!S || !Number.isFinite(measure)) return 1;
  return measure >= S.by[1] ? 3 : measure >= S.by[0] ? 2 : 1;
}
export const sidePay = (svc, tier) => (SIDE_JOBS[svc] ? SIDE_JOBS[svc].tiers[Math.max(1, Math.min(3, tier)) - 1][0] : 0);
// the prize table rows (worker/prizes.js spreads these into PRIZES)
export const SIDE_PRIZES = Object.freeze(Object.fromEntries(SIDE_IDS.flatMap((svc) =>
  SIDE_JOBS[svc].tiers.map(([amount, gap], i) => [sideKind(svc, i + 1), Object.freeze({ amount, gap, group: SIDE_GROUP })]))));

// ---------------------------------------------------------------- street races
// against the three AI rivals (a solo grid): a set prize for a win, by the race's length (laps; a sprint is 1)
export const RACE_AI_PRIZES = Object.freeze({
  "race-ai-1": Object.freeze({ amount: 1500, gap: 50, group: "raceai" }),   // 1 lap or a sprint
  "race-ai-3": Object.freeze({ amount: 2500, gap: 90, group: "raceai" }),   // 2-3 laps
  "race-ai-5": Object.freeze({ amount: 4000, gap: 150, group: "raceai" }),  // 5 laps
});
export const raceAiKind = (laps) => (laps >= 5 ? "race-ai-5" : laps >= 2 ? "race-ai-3" : "race-ai-1");

// between players: the buy-in the organizer picks (0 = no stakes), the pot the server holds
export const RACE_POT = Object.freeze({
  buyIns: Object.freeze([0, 250, 500, 1000, 1250]),   // 8 racers at $1,250 = a $10,000 pot at most (plan: $1,000-$10,000)
  maxRacers: 8,
  openMin: 10,          // a pot that never starts is refunded this many real minutes after it opened
  raceMin: 25,          // a started pot settles (or refunds) this many real minutes after the start at the latest
  lapSec: 20,           // no finish report sooner than this many seconds a lap after the start (server clock)
  laps: Object.freeze([1, 2, 3, 5]),
});
// the pot's key: the race (the shared grid's id) and its buy-in, so a new stake is a new pot
export const potKey = (raceId, buyIn) => `${raceId}:${buyIn}`;
export const POT_KEY = /^([A-Za-z0-9-]{6,40}):(\d{1,5})$/;
export const potBuyIn = (key) => { const m = POT_KEY.exec(String(key || "")); return m && RACE_POT.buyIns.includes(Number(m[2])) && Number(m[2]) > 0 ? Number(m[2]) : 0; };
