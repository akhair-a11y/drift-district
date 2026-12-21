// 41.9. These definitions are intentionally outside the live mission registry.
// The authority supplies positions, time, roster, random source and mission token.
// Never accept a client-authored run, role, prize or completion flag.
import { computePayoutSplit } from "../crew-rules.js";
import { createSeaHeistChain, computeFinalPayout, recordCooldowns } from "../sea-chain.js";
import { createTwoPersonAction, triggerHalf, supportRoleFor } from "../two-person.js";

const task = (at, text) => ({ at, text });
export const SHIP_JOBS = {
  yacht: {
    name: "The Anchorage Job", vessel: "superyacht", range: [50000,80000],
    prep: { id:"uniform", label:"Collect a waiter uniform from the caterer" },
    extra: task("engineRoom","Take the antique compass"),
    roles: ["Waiter","Climber"],
    paths: [
      [task("safeRoom","Use the uniform to find the collector’s safe")],
      [task("anchorChain","Climb the stern chain"),task("engineRoom","Loop the cameras"),task("engineRoom","Cut power")],
    ],
    pair: [task("safeRoom","Turn the safe handle"),task("engineRoom","Release the door relay")],
    exit: task("tenderDock","Escape together by tender or jet ski"),
    rides:["tender","jet_ski"],
  },
  tide: {
    name: "Iron Tide", vessel:"freighter", range:[60000,90000],
    prep: { id:"barge", label:"Bring a cargo barge alongside the freighter" },
    extra: task("bridgeManifest","Take the sealed dispatch bag"),
    roles: ["Spotter","Crane operator"],
    paths: [
      [task("bridgeManifest","Read the manifest and call the container code")],
      [task("containerRows","Find the row and verify the container code")],
    ],
    pair: [task("bridgeManifest","Hold off the bow and stern patrols"),task("crane","Lower the container onto the barge")],
    exit: task("bargeDock","Board the loaded barge"), rides:["barge"],
  },
  current: {
    name:"The Lucky Current", vessel:"casino_boat", range:[70000,110000],
    prep: { id:"chips", label:"Get a seat at the manager’s table" },
    extra: task("mainLounge","Grab the high-limit chips"),
    roles:["Player","Diver"],
    paths:[
      [task("mainLounge","Play a hand at the manager’s table"),task("mainLounge","Lift the manager’s card")],
      [task("lowerBoard","Board from below and take the second card")],
    ],
    pair:[task("keycardDoorA","Swipe the manager’s card"),task("keycardDoorB","Swipe the crew card")],
    loot:task("cashCage","Empty the cash cage"),
    exit:task("lowerBoard","Fight past security to the boat"), rides:["boat"],
  },
};

export function prepareShip(id, { token, crewIds, cooldowns, now, rng }) {
  const job = Object.hasOwn(SHIP_JOBS,id) && SHIP_JOBS[id];
  if (!job) return {ok:false,error:"Unknown vessel"};
  const result = createSeaHeistChain({
    heistId:id, token, crewIds, cooldowns, now, rng, preps:[job.prep],
    mainPrizeRange:job.range, escapes:["escape_boat"],
    extraLootPool:[{id:"side",label:job.extra.text,value:2000}],
  });
  if (result.ok && result.chain.crewIds.length < 2) return {ok:false,error:"Bring a partner"};
  return result;
}

// Run only on the authoritative side when 37.1 mounts these jobs. Points are
// resolved from the active vessel so a different mooring needs no script edits.
export function shipFinale(chain, vessel, { night, rng = Math.random } = {}) {
  const id = chain.heistId, job = SHIP_JOBS[id];
  if (!job || chain.phase !== "finale" || !chain.plan || !chain.finaleUnlocked ||
      chain.crewIds.length < 2 || vessel.kind !== job.vessel || !vessel.heistActive ||
      !vessel.points || ((id === "current" || chain.plan.approach === "stealth_swim") && !night)) return null;
  const crew = chain.crewIds, points = vessel.points, progress = [0,0];
  const row = id === "tide" ? Math.min(2, Math.floor(rng()*3)) : -1;
  const code = row < 0 ? null : "ABC"[row] + "-" + (100 + Math.min(899,Math.floor(rng()*900)));
  let pair = createTwoPersonAction(id === "tide" ? "hack_defend" : "keycards");
  let loot = !job.loot, done = false, last = chain.createdAtMs, ride;
  const aboard = new Set(), active = new Set(crew);
  const operators = crew.slice(0,2);
  let extra = false, switchAt = 0;
  // Called by the host after the crew reconnect window expires.
  function departed(player, now) {
    if (done || !active.has(player) || active.size < 2 || !Number.isFinite(now) || now < last) return false;
    active.delete(player);
    aboard.delete(player);
    last = now;
    const slot = operators.indexOf(player);
    if (slot >= 0) {
      operators[slot] = [...active].find(p => !operators.includes(p)) || operators[1-slot];
      if (!pair.completed) pair = createTwoPersonAction(pair.kind);
      switchAt = now + 2000;
    }
    done = aboard.size === active.size;
    return true;
  }
  function slotFor(player) {
    if (!active.has(player)) return -1;
    if (active.size === 1) {
      if (!ready()) return progress[0] < job.paths[0].length ? 0 : 1;
      return pair.sides.a ? 1 : 0;
    }
    return operators.includes(player) ? operators.indexOf(player) : crew.indexOf(player);
  }
  const ready = () => job.paths.every((path,i) => progress[i] === path.length);
  const within = (p,q) => q && Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z) <= q.radius;
  function view(player) {
    const i = slotFor(player);
    if (i < 0) return null;
    const role = job.roles[i] || supportRoleFor(i);
    let objective;
    if (done) objective = null;
    else if (pair.completed) objective = loot ? job.exit : job.loot;
    else if (i < 2) objective = job.paths[i][progress[i]] || (ready() ? job.pair[i] : null);
    const alert = chain.plan.approach === "boat_assault" || (id === "tide" && progress[0] > 0) ||
      (id === "current" && pair.completed);
    return {role, objective, alert, done, extra:loot && pair.completed && !extra && !done ? job.extra : null,
      intel:chain.intelTags, code:(i === 0 || active.size === 1) && progress[0] ? code : null,
      guards:alert ? (id === "tide" ? ["bow","stern"] : ["security"]) : []};
  }
  function interact(player, pos, now, input = {}) {
    const i = slotFor(player), objective = view(player)?.objective;
    if (!objective || !pos || !Number.isFinite(now) || now < last || now < switchAt || aboard.has(player)) return false;
    if (input.extra) {
      if (extra || !pair.completed || !loot || !within(pos,points[job.extra.at])) return false;
      extra = true;
      last = now;
      return true;
    }
    const target = points[objective.at];
    if (Array.isArray(target)) {
      if (!progress[0] || input.code !== code || !within(pos,target[row])) return false;
    } else if (!within(pos,target)) return false;
    last = now;
    if (objective === job.exit) {
      if (!job.rides.includes(input.ride) || (ride && ride !== input.ride) || aboard.has(player)) return false;
      ride = input.ride;
      aboard.add(player);
      done = aboard.size === active.size;
    } else if (objective === job.loot) loot = true;
    else if (!ready()) progress[i]++;
    else {
      const solo = active.size === 1;
      const result = triggerHalf(pair,player,i ? "b" : "a",now,{disconnectedFallback:solo});
      if (solo) switchAt = now + 2000;
      pair = result.action;
      return result.ok;
    }
    return true;
  }
  // Preview only. 37.1 must settle once against the stored run and crew.
  function result() {
    if (!done) return null;
    const payout = computeFinalPayout(chain,{extraLootValue:extra ? chain.maxExtraLootValue : 0});
    return {base:payout.mainPrize, bonus:payout.scoutBonus, extra:payout.extraLoot,
      split:computePayoutSplit(payout.total,[...active]).shares, cooldowns:recordCooldowns(chain,last)};
  }
  return { view, interact, result, departed };
}
