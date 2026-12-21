// Online plan 38.7 (co-op R63): the reworked heists, with prep jobs and crew payouts (PLAN.md "Missions": "heists
// with prep", "$50,000 - $150,000", "every heist is crew only"). Pure data, shared by the game (heist-prep.js builds
// the prep runs, mg-heist.js the finales) and the server (worker/missions.js checks and pays through catalogue.js).
// No imports.
//
// A heist is a finale job (crew of 2-4, crew only, `heist: true`) and the prep jobs before it. The finale's
// `requires: { jobs, within }` says which preps the leader must have finished (as the leader or an accepted crew
// member, with no cheats) in the last `within` real minutes, and since their last finished finale of that heist (a
// finale uses the preps up). worker/missions.js refuses the finale's start until they're all done and lists what's
// done on the board (status row `prep`). Every job here is an activity of its own id, run through the 37.5 minigame
// bridge (missions/engine.js), so a signed-in leader's run reserves it and the server pays once.
//  - Preps (crew 1-4, a flat fee for expenses): steal a vehicle (take the parked one, lose the owner's call to the
//    police, bring it to the lockup), grab an item (stand over it, the guards and an alarm, then the lockup with no
//    stars), case the place (stand at each lookout point for a few seconds with no stars, the photos).
//  - Finales (crew 2-4): open the place (the Meridian Vault: two keycards turned together, then the drill; the
//    consignment: cut the container's lock), the alarm and the guards, grab the bags (so many a player), drive them to
//    the safe spot. Pay: the fee + each bag delivered, capped by the server, +25% per extra player, split by the
//    leader's split (15% at least each; crew-rules.js). The plain Meridian Job (data/existing.js) stays as it was.
// Guests play every prep and finale for fun: no pay and no API call (the finale's prep gate is the server's).

export const HEIST_RULES = Object.freeze({
  prepWindow: 120,       // real minutes a finished prep counts for
  prepPay: 2000,         // what a prep pays the crew (before the crew bonus): its costs
  prepCooldown: 20,      // real minutes before the same player can do that prep again
  prepMaxTime: 900,
});

// ---------------------------------------------------------------- the heists
// site: the place the finale happens (a WORLD.sites id); bags, bag ($ each, the job's loot step), carry (bags a player);
// drill: seconds to open it once started; guards: posted inside (+1 per extra crew member, at most guardsMax); stars:
// the alarm's wanted level; safeD: the safe spot's distance from the site (metres, seeded); time: the run's limit.
// Each prep: kind steal | grab | scout; at / to: WORLD.sites ids (snapped to open ground by a road); vehicle: the
// traffic type to steal; guards: posted at the item; points: lookout points round `at` (the start by `from`, if
// given: away from the place itself); hold: seconds at each.
export const HEISTS = Object.freeze([
  {
    id: "vault-meridian", name: "The Meridian Vault", contact: "fixer", minRep: 3, site: "bank",
    fee: 50000, bags: 8, bag: 8000, carry: 3, drill: 25, keycards: true, guards: 2, guardsMax: 4, stars: 4,
    safeD: [420, 620], time: 900, minTime: 240, maxTime: 1500, cooldown: 60, respawn: 30, xp: 4000, risk: "Extreme", col: "#3fd0a0",
    desc: "Nadia's big one: the whole Meridian Trust vault. Turn the two time-lock keycards together, drill the door, take the bags, lose the police.",
    preps: [
      { id: "prep-vault-van", kind: "steal", name: "Vault prep: the getaway van", vehicle: "van", at: "gas", to: "racehq", stars: 2, minTime: 45, xp: 400,
        desc: "The crew needs a clean van with no history. One is filling up at the gas station: take it and bring it to the lockup by Race HQ with no heat." },
      { id: "prep-vault-card", kind: "grab", name: "Vault prep: the time-lock keycard", at: "plaza", to: "parking", guards: 2, stars: 2, minTime: 45, xp: 400,
        desc: "The bank's night manager hands a keycard case to two minders at the central plaza. Take it off them and get it to the car park clean." },
      { id: "prep-vault-scout", kind: "scout", name: "Vault prep: case the bank", at: "bank", from: "spire", points: 3, hold: 4, minTime: 30, xp: 300,
        desc: "Photograph the bank from three lookout points: the cameras, the doors, the guards' shift. Don't draw any heat while you do it." },
    ],
  },
  {
    id: "dock-consignment", name: "The Dockside Consignment", contact: "broker", minRep: 4, site: "containers",
    fee: 60000, bags: 8, bag: 11250, carry: 2, drill: 20, keycards: false, guards: 3, guardsMax: 5, stars: 4,
    safeD: [480, 700], time: 960, minTime: 240, maxTime: 1500, cooldown: 60, respawn: 30, xp: 5000, risk: "Extreme", col: "#ffb347",
    desc: "Elliot's buyer wants a whole container of bonded goods from the docks. Cut the lock, get past the yard's guards, run the crates to the safe spot.",
    preps: [
      { id: "prep-dock-truck", kind: "steal", name: "Dock prep: the box truck", vehicle: "truck", at: "warehouse", to: "respray", stars: 2, minTime: 45, xp: 500,
        desc: "The crates need a truck that belongs at the docks. Take the one at the warehouse and park it at the lockup by the respray with no heat." },
      { id: "prep-dock-manifest", kind: "grab", name: "Dock prep: the shipping manifest", at: "terminal", to: "freight", guards: 3, stars: 2, minTime: 45, xp: 500,
        desc: "The manifest says which container holds the goods. It's in a case at the ferry terminal with three minders: take it to the freight yard clean." },
    ],
  },
].map((h) => Object.freeze({ ...h, safeD: Object.freeze(h.safeD), preps: Object.freeze(h.preps.map((p) => Object.freeze({ ...p, heist: h.id }))) })));

export const heistById = (id) => HEISTS.find((h) => h.id === id) || null;
export const PREPS = Object.freeze(HEISTS.flatMap((h) => h.preps));
export const prepById = (id) => PREPS.find((p) => p.id === id) || null;
export const heistLoot = (H) => H.bags * H.bag;
// the loot a finale reports for so many bags delivered (whole bags, never more than there are)
export const finaleLoot = (H, delivered) => Math.max(0, Math.min(H.bags, Math.floor(Number(delivered) || 0))) * H.bag;

// what's done towards a finale: def (the finale's job), doneAt ({ prep id: when it last finished, ms }), since (when
// this player's last finale of it finished, ms, or 0), now (ms). null for a job with no preps.
// -> { done: [ids], missing: [ids], of, until (when the first done prep runs out, ms, or 0) }
export function prepStatus(def, doneAt, since, now) {
  const R = def && def.requires;
  if (!R || !Array.isArray(R.jobs)) return null;
  const at = doneAt && typeof doneAt === "object" ? doneAt : {};
  const from = Math.max(Number(since) || 0, now - R.within * 60000);
  const done = R.jobs.filter((id) => Number.isFinite(at[id]) && at[id] > from);
  const missing = R.jobs.filter((id) => !done.includes(id));
  const until = done.length ? Math.min(...done.map((id) => at[id])) + R.within * 60000 : 0;
  return { done, missing, of: R.jobs.length, until };
}

// ---------------------------------------------------------------- the jobs (catalogue.js registers them)
const PREP_MISSIONS = PREPS.map((p) => {
  const H = heistById(p.heist);
  return {
    id: p.id, name: p.name, contact: H.contact, minRep: H.minRep, minigame: p.id, start: p.id,
    crew: { min: 1, max: 4 },
    steps: [{ kind: "minigame", name: p.id, place: p.id, text: `Go to the start of ${p.name.replace(/^.*prep: /, "")} and take the job` }],
    payout: { min: HEIST_RULES.prepPay, max: HEIST_RULES.prepPay },
    limits: { minTime: p.minTime, maxTime: HEIST_RULES.prepMaxTime, maxLoot: 0 },
    cooldown: HEIST_RULES.prepCooldown, risk: p.kind === "scout" ? "Low" : "Medium",
    tags: p.kind === "steal" ? ["Driving"] : p.kind === "grab" ? ["Armed", "On the move"] : ["Stealth"],
    xp: p.xp, tab: "Jobs", group: "Heists",
    description: `${p.desc} Prep for ${H.name}: counts for ${HEIST_RULES.prepWindow / 60} hours.`,
  };
});
const FINALE_MISSIONS = HEISTS.map((H) => ({
  id: H.id, name: H.name, contact: H.contact, minRep: H.minRep, minigame: H.id, start: H.id,
  crew: { min: 2, max: 4 }, crewOnly: true, heist: true,
  requires: Object.freeze({ jobs: Object.freeze(H.preps.map((p) => p.id)), within: HEIST_RULES.prepWindow }),
  steps: [{ kind: "minigame", name: H.id, place: H.id, text: `Meet the crew for ${H.name} and start the job` }],
  payout: { min: H.fee, max: H.fee + heistLoot(H) },
  limits: { minTime: H.minTime, maxTime: H.maxTime, maxLoot: heistLoot(H) },
  lootStep: H.bag, respawn: H.respawn, cooldown: H.cooldown,
  risk: H.risk, tags: ["Armed", "Driving"], xp: H.xp, tab: "Jobs", group: "Heists",
  description: `${H.desc} Crew of 2-4. Needs the ${H.preps.length} prep jobs first. $${H.bag.toLocaleString("en-US")} a bag, ${H.bags} bags.`,
}));
export const HEISTS_MISSIONS = Object.freeze([...PREP_MISSIONS, ...FINALE_MISSIONS].map((m) => Object.freeze(m)));

// a finale's `requires` must name real prep jobs of this file, inside a sane window (checked at load: a bad edit fails
// every check instead of shipping)
for (const m of FINALE_MISSIONS) {
  const R = m.requires;
  if (!R.jobs.length || R.jobs.some((id) => !prepById(id)) || !Number.isInteger(R.within) || R.within < 10 || R.within > 24 * 60)
    throw new Error(`heist ${m.id}: requires needs real prep jobs and a window of 10-1440 minutes`);
}
