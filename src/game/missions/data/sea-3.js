// Stage 41.10, isolated simulations. Feed only authoritative snapshots and
// elapsed time. The host owns the mission and its settlement, never a client.
import { CHANNELS, SEA_Y } from "../../world-plan.js";
import { createSeaHeistChain, computeFinalPayout, recordCooldowns } from "../sea-chain.js";
import { computePayoutSplit } from "../crew-rules.js";
import { createTwoPersonAction, triggerHalf } from "../two-person.js";

export const OFFSHORE = {
  saltpan: {name:"Saltpan Rig", range:[60000,100000], approach:"heli_drop", escape:"escape_heli",
    prep:{id:"airlift",label:"Secure a helicopter with a door gun"}},
  westwater: {name:"Westwater Cut", range:[35000,60000], approach:"boat_assault", escape:"escape_boat",
    prep:{id:"launch",label:"Stage a speedboat below Lakeshore Drive"}},
};
export function offshorePrep(id,{token,now,crewIds,cooldowns,rng}) {
  const job = Object.hasOwn(OFFSHORE,id) && OFFSHORE[id];
  if (!job) return {ok:false};
  const result = createSeaHeistChain({heistId:id,token,now,crewIds,cooldowns,rng,
    approaches:[job.approach], escapes:[job.escape], mainPrizeRange:job.range, preps:[job.prep]});
  return result.ok && result.chain.crewIds.length < 2 ? {ok:false} : result;
}

// Follow the same centreline used by the terrain and bridges. Clamp at the sea.
const path = CHANNELS.find(c=>c.id === "cut").pts;
export function bargePosition(distance) {
  let rem = Math.max(0,distance);
  for (let i=1;i<path.length;i++) {
    const [x,z] = path[i-1], dx = path[i][0]-x, dz = path[i][1]-z, len = Math.hypot(dx,dz);
    if (rem <= len || i === path.length-1) {
      const t = Math.min(1,rem/len);
      return {x:x+dx*t, y:SEA_Y+1.2, z:z+dz*t, heading:Math.atan2(dx,dz), end:t===1 && i===path.length-1};
    }
    rem -= len;
  }
}
const near = (p,q,r=q.radius) => !!p && Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z) <= r;
export function offshoreFinale(chain,rig) {
  const salt = chain.heistId === "saltpan";
  if (chain.phase !== "finale" || !chain.plan || (!salt && chain.heistId !== "westwater") ||
      (salt && !rig?.serverTerminal)) return null;
  const active = new Set(chain.crewIds);
  let [lead,cover] = chain.crewIds;
  // Only after the host has expired the 37.8 reconnect grace period.
  function departed(player,now) {
    if (!active.has(player) || active.size<2 || !Number.isFinite(now) || now<last ||
        phase==="done" || phase==="failed") return false;
    active.delete(player);
    last = now;
    const replacement = [...active].find(p=>p!==lead && p!==cover);
    if (lead===player) lead = replacement || cover;
    if (cover===player) cover = replacement || lead;
    return true;
  }
  let phase = salt ? "land" : "drop", elapsed = 0, download = 0, waves = 0;
  let bags = 0, loose = null, blocked = false, transfer = createTwoPersonAction("drive_shoot");
  let last = chain.createdAtMs, prevDrop = -Infinity, defendedUntil = -Infinity;
  let soloStation = 0;
  function tick(now, members) {
    if (phase === "done" || phase === "failed" || !Number.isFinite(now) || now <= last) return;
    // Long gaps in the host's samples must not award unobserved defence time.
    const dt = Math.min(.25,(now-last)/1000);
    last = now;
    const a = members.get(lead), b = members.get(cover);
    if (!a || !b) return;
    const solo = lead===cover;
    if (salt) {
      if (phase === "land") {
        if (a.landed && b.landed && near(a,rig.helipad) && near(b,rig.helipad)) phase="download";
      } else if (phase === "download") {
        const guarding = b.defending && (near(b,rig.boatDock,9) || near(b,rig.helipad));
        if (guarding) defendedUntil = now+30000;
        if (near(a,rig.serverTerminal) && a.use && (solo ? now<defendedUntil : guarding)) {
          download += dt*(solo ? .55 : 1);
          waves = Math.min(3,1+Math.floor(download/15));
          if (download >= 45) phase = "evacuate";
        }
      } else if (phase === "evacuate") {
        if (solo && a.heli && a.gunner && near(a,rig.helipad,12)) soloStation += dt;
        const staffed = solo ? soloStation >= 4 : b.gunner;
        if (a.heli && a.heli === b.heli && a.pilot && staffed && near(a,rig.helipad,12)) {
          transfer = triggerHalf(transfer,lead,"a",now).action;
          transfer = triggerHalf(transfer,cover,"b",now,{disconnectedFallback:solo}).action;
          if (transfer.completed) phase = "fly";
        }
      } else if (phase === "fly" && a.heli && a.heli === b.heli && a.pilot && (solo || b.gunner) &&
                 !a.landed && !near(a,rig.helipad,120)) phase = "done";
      return;
    }
    elapsed += dt*(solo ? .55 : 1);
    const deck = bargePosition(elapsed*2.5);
    if (deck.end) { phase = "failed"; return; }
    if (phase === "drop") {
      // A bridge jump must begin over the moving barge, not on the bank.
      if (now-prevDrop < 2500 && near(a,deck,4) && a.onDeck) phase = "collect";
      if (a.onBridge && a.y > deck.y+3 && Math.hypot(a.x-deck.x,a.z-deck.z)<8) prevDrop = now;
      return;
    }
    if (!solo && !b.speedboat) return;
    if (b.speedboat && b.blockingPatrol && near(b,deck,24)) blocked = true;
    if (phase === "collect") {
      if (loose && b.speedboat && near(b,loose,4)) {
        loose = null;
        if (++bags === 3) phase = "pickup";
      } else if (!loose && a.onDeck && a.use && near(a,deck,5)) {
        loose = {x:deck.x+Math.cos(deck.heading)*5,y:SEA_Y,z:deck.z-Math.sin(deck.heading)*5};
      }
    } else if (phase === "pickup" && blocked && b.speedboat && a.speedboat === b.speedboat && near(b,deck,12)) phase="done";
  }
  function status() {
    return {phase,download,waves,lead,cover,bags,loose:loose && {...loose},blocked,
      barge:salt ? null : bargePosition(elapsed*2.5)};
  }
  function result() {
    if (phase !== "done") return null;
    const payout = computeFinalPayout(chain);
    return {base:payout.mainPrize,split:computePayoutSplit(payout.total,[...active]).shares,
      cooldowns:recordCooldowns(chain,last)};
  }
  return { tick, status, result, departed };
}
