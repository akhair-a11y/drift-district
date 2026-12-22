// 41.11. Host-side scenario logic only. No live mission registration or wallet writes.
import { createSeaHeistChain, completePrep, computeFinalPayout, recordCooldowns } from "../sea-chain.js";
import { createTwoPersonAction, triggerHalf } from "../two-person.js";
import { computePayoutSplit } from "../crew-rules.js";

const preps = [
  {id:"boat",label:"Steal a quiet submersible launch"},
  {id:"rotation",label:"Copy the guard rotation at the radio mast"},
  {id:"charge",label:"Plant a charge on the generator"},
];
const near = (p,q) => !!p && Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)<=q.radius;
const at = (island,id) => island.interactions.find(p=>p.id===id);
export function kingfisherPrep({token,crewIds,now,cooldowns,rng}) {
  const result = createSeaHeistChain({token,crewIds,now,cooldowns,rng,heistId:"kingfisher",
    preps, mainPrizeRange:[120000,200000],escapes:["escape_boat","escape_heli"]});
  return result.ok && result.chain.crewIds.length < 2 ? {ok:false} : result;
}

// Called with the host's snapshot of the actor, not the contents of an input message.
export function islandPrepStep(chain,island,player,snapshot) {
  if (!chain.crewIds.includes(player) || chain.phase !== "prep") return null;
  const step = chain.completedPreps.length;
  if (step===0 ? !snapshot?.stolenLaunch : !near(snapshot,at(island,step===1?"radioMast":"generator"))) return null;
  return completePrep(chain,preps[step].id).chain;
}

export function islandFinale(chain,island,night) {
  if (!night || chain.heistId!=="kingfisher" || chain.phase!=="finale" || !chain.plan ||
      !preps.every(p=>chain.completedPreps.includes(p.id))) return null;
  const active = new Set(chain.crewIds);
  let [sniper,runner] = chain.crewIds;
  const heli = chain.plan.escape==="escape_heli";
  const exits = island.interactions.filter(q=>heli ? q.id==="helipadEscape" : q.kind==="dock-berth");
  const towers = island.spec.pois.guardTowers.map(t=>({...t,y:t.y+t.height,radius:3}));
  let phase="blackout", last=chain.createdAtMs, resumeAt=last, pair=createTwoPersonAction("keycards");
  function departed(id,now) {
    if (!active.has(id) || active.size<=1 || !Number.isFinite(now) || now<last || phase==="done") return false;
    active.delete(id);
    const reserve = [...active].find(p=>p!==sniper && p!==runner);
    if (id===sniper) sniper = reserve || runner;
    if (id===runner) runner = reserve || sniper;
    last=now;
    resumeAt=now+2000;
    pair=createTwoPersonAction("keycards");
    return true;
  }
  // Positions, items, vehicle identities and clock must all be sampled by the host.
  function step(now,players) {
    if (!Number.isFinite(now) || now<last || now<resumeAt || phase==="done") return;
    last=now;
    const a=players.get(sniper), b=players.get(runner), solo=sniper===runner;
    if (!a || !b) return;
    if (phase==="blackout") {
      if (a.use && near(a,at(island,"generator"))) phase="overwatch";
    } else if (phase==="overwatch") {
      if (a.aiming && towers.some(t=>near(a,t))) phase="cross";
    } else if (phase==="cross") {
      if (!solo && (!a.aiming || !towers.some(t=>near(a,t)))) phase="overwatch";
      else if (near(b,at(island,"vaultEntry"))) phase="swap";
    } else if (phase==="swap") {
      for (const [id,side,point] of [[sniper,"a","vaultBreakerOutside"],[runner,"b","vaultPanelInside"]]) {
        const p=players.get(id);
        if (!p.use || !near(p,at(island,point))) continue;
        const result=triggerHalf(pair,id,side,now,{disconnectedFallback:solo});
        pair=result.action;
        if (solo) resumeAt=now+2000;
        if (result.completed) { phase="escape"; break; }
      }
    } else if (phase==="escape") {
      const exit = exits.find(q=>near(a,q));
      const ride = heli ? a.stolenHeli : a.boat;
      if (exit && ride && [...active].every(id=>{
        const p=players.get(id);
        return near(p,exit) && (heli ? p.stolenHeli : p.boat)===ride;
      })) phase="done";
    }
  }
  function status() {
    return {phase,sniper,runner,blackout:phase!=="blackout",intel:chain.intelTags,
      alarm:chain.plan.approach==="boat_assault",exits};
  }
  function result() {
    if (phase!=="done") return null;
    const prize=computeFinalPayout(chain);
    return {base:prize.mainPrize,bonus:prize.scoutBonus,split:computePayoutSplit(prize.total,[...active]).shares,
      cooldowns:recordCooldowns(chain,last)};
  }
  return {step,status,result,departed};
}
