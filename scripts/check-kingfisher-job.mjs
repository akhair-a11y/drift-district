import assert from "node:assert/strict";
import { buildKingfisherIsland } from "../src/game/isles/kingfisher.js";
import { kingfisherPrep,islandPrepStep,islandFinale } from "../src/game/missions/data/sea-kingfisher.js";
import { choosePlan, tagIntel } from "../src/game/missions/sea-chain.js";
const island=buildKingfisherIsland(null);
const point = id=>({...island.interactions.find(p=>p.id===id),use:true});
const tower=island.spec.pois.guardTowers[0];
const perch={...tower,y:tower.y+tower.height,aiming:true};
for (const approach of ["stealth_swim","boat_assault"]) for (const escape of ["escape_boat","escape_heli"]) {
  const options={token:"test",crewIds:["a","b"],now:0,rng:()=>.5};
  let {chain}=kingfisherPrep(options);
  const prep=(id,snapshot)=>islandPrepStep(chain,island,id,snapshot);
  assert.equal(prep("a",point("generator")),null);
  assert.equal(prep("stranger",{stolenLaunch:true}),null);
  chain=tagIntel(chain,"towers").chain;
  chain=prep("a",{stolenLaunch:true});
  chain=prep("b",point("radioMast"));
  assert.equal(choosePlan(chain,{approach,escape}).ok,false);
  chain=prep("a",point("generator"));
  chain=choosePlan(chain,{approach,escape}).chain;
  assert.equal(islandFinale(chain,island,false),null);
  for(const solo of [false,true]) {
    const run=islandFinale(chain,island,true);
    if (solo) assert.ok(run.departed("b",0));
    let t=0;
    function step(a,b,dt=3000) { run.step(t+=dt,new Map([["a",a],["b",b]])); }
    step(point("generator"),{});
    step({...tower,aiming:true},{});
    assert.equal(run.status().phase,"overwatch");
    step(perch,{});
    step(solo ? point("vaultEntry") : perch,point("vaultEntry"));
    assert.equal(run.status().phase,"swap");
    const panel=point("vaultPanelInside"),breaker=point("vaultBreakerOutside");
    if (!solo) {
      step(breaker,{});
      step({},panel,1100);
      assert.equal(run.status().phase,"swap");
      step(breaker,panel);
    } else {
      step(breaker,{});
      step(panel,{});
    }
    assert.equal(run.status().phase,"escape");
    assert.equal(run.result(),null);
    const ride={...run.status().exits[0],[escape==="escape_boat" ? "boat":"stolenHeli"]:3};
    if(!solo) {step(ride,{});assert.equal(run.result(),null);}
    step(ride,ride);
    assert.equal(run.result().base,160000);
    assert.equal(run.result().bonus,16000);
    assert.equal(run.result().split.a,solo ? 176000 : 88000);
    assert.equal(kingfisherPrep({...options,now:t+1,cooldowns:run.result().cooldowns}).ok,false);
  }
  console.log("Kingfisher",approach,escape,"and reconnect timeout fallback OK");
}
island.dispose();

// 41.11 live (A-islands): Kingfisher Island as a real job on the board, on the island in the world (isle-world.js):
// night only, the three preps in the run, the blackout, overwatch, the breaker and the panel together, the vault, out
// by sea or air; guests for fun with no API call, a crew of two, the server pays once (sea-jobs-harness.mjs)
const { runSeaJobsCheck } = await import("./sea-jobs-harness.mjs");
const liveFails = await runSeaJobsCheck(["kingfisher-island"], "Kingfisher");
console.log(liveFails ? `${liveFails} Kingfisher live check(s) failed` : "Kingfisher Island live checks passed");
process.exit(liveFails ? 1 : 0);
