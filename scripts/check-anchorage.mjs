import assert from "node:assert/strict";
import { Scene } from "three";
import { createAnchorageManager } from "../src/game/isles/anchorage.js";
import { SHIP_JOBS, prepareShip, shipFinale } from "../src/game/missions/data/sea-2.js";
import { tagIntel, completePrep, choosePlan, SEA_COOLDOWN_MS } from "../src/game/missions/sea-chain.js";

const manager = createAnchorageManager(new Scene());
const rng = () => .5;
const options = { token:"fixture", crewIds:["first","second"], now:0, rng };
for (const [id, job] of Object.entries(SHIP_JOBS)) {
  const vessel = manager.setHeistActive(job.vessel,true);
  assert.equal(vessel.heistTitle,job.name);
  assert.equal(prepareShip(id,{...options,crewIds:["one"]}).ok,false);
  for (const approach of ["stealth_swim","boat_assault","heli_drop"]) {
    const plan = {approach, escape:"escape_boat"};
    const start = prepareShip(id,options).chain;
    assert.equal(choosePlan(start,plan).ok,false);
    const scout = approach === "stealth_swim";
    const prep = completePrep(scout ? tagIntel(start,"guards").chain : start,job.prep.id);
    const chain = choosePlan(prep.chain,plan).chain;
    if (scout || id === "current") assert.equal(shipFinale(chain,vessel,{night:false}),null);
    const team = prepareShip(id,{...options,crewIds:["one","two","three","four"]});
    const large = shipFinale(choosePlan(completePrep(team.chain,job.prep.id).chain,plan).chain,vessel,{night:true,rng});
    assert.equal(large.view("three").role,"lookout");
    assert.equal(large.view("four").role,"heavy_support");
    assert.equal(large.interact("three",vessel.points[job.paths[0][0].at],2000),false);
    assert.ok(large.departed("one",2000));
    assert.equal(large.view("one"),null);
    assert.equal(large.view("three").role,job.roles[0]);
    const run = shipFinale(chain,vessel,{night:true,rng});
    const [a,b] = chain.crewIds, p = vessel.points;
    let t = 1000;
    assert.equal(run.result(),null);
    assert.equal(run.view("outsider"),null);
    assert.equal(run.interact(a,{x:0,y:0,z:0},t),false);
    assert.equal(run.view(a).alert,approach === "boat_assault");
    for (const step of job.paths[0]) assert.ok(run.interact(a,p[step.at],t+=3000));
    assert.equal(run.view(a).objective,null);
    if (id === "tide") {
      const {code,guards} = run.view(a);
      assert.deepEqual(guards,["bow","stern"]);
      assert.equal(run.view(b).code,null);
      assert.equal(run.interact(b,p.containerRows[1],t,{code:"wrong"}),false);
      assert.equal(run.interact(b,p.containerRows[0],t,{code}),false);
      assert.ok(run.interact(b,p.containerRows[1],t+=3000,{code}));
    } else for (const step of job.paths[1]) assert.ok(run.interact(b,p[step.at],t+=3000));
    const left = p[job.pair[0].at], right = p[job.pair[1].at];
    assert.ok(run.interact(a,left,t+=3000));
    assert.equal(run.interact(a,right,t),false);
    if (id !== "tide") {
      assert.equal(run.interact(b,right,t+=1001),false);
      assert.ok(run.interact(a,left,t+=500));
    }
    assert.ok(run.interact(b,right,t+=500));
    if (job.loot) assert.ok(run.interact(b,p[job.loot.at],t+=2000));
    if (scout) {
      assert.ok(run.interact(b,p[job.extra.at],t+=3000,{extra:true}));
      assert.equal(run.interact(b,p[job.extra.at],t,{extra:true}),false);
    }
    const exit = p[job.exit.at], ride = {ride:job.rides.at(scout ? -1 : 0)};
    assert.equal(run.interact(a,exit,t,{ride:"car"}),false);
    assert.ok(run.interact(a,exit,t+=3000,ride));
    assert.equal(run.result(),null);
    assert.ok(run.interact(b,exit,t+=1000,ride));
    const {base,extra,bonus,split,cooldowns} = run.result();
    assert.equal(extra,scout ? 2000 : 0);
    assert.ok(base >= job.range[0] && base <= job.range[1]);
    assert.equal(bonus,scout ? Math.round((base+extra)*.1) : 0);
    assert.equal(split[a]+split[b],base+extra+bonus);
    assert.equal(cooldowns[b],t+SEA_COOLDOWN_MS);
    assert.equal(prepareShip(id,{...options,now:t+1,cooldowns}).ok,false);
    assert.equal(run.interact(a,exit,t,ride),false);
    const solo = shipFinale(chain,vessel,{night:true,rng});
    assert.ok(solo.departed(b,t));
    assert.equal(solo.interact(a,p[job.paths[0][0].at],t),false);
    for (let i=0;i<12 && !solo.result();i++) {
      const {objective,code} = solo.view(a);
      const target = p[objective.at];
      assert.ok(solo.interact(a,Array.isArray(target)?target[1]:target,t+=3000,{code,...ride}));
    }
    assert.ok(solo.result());
    console.log(job.name,approach,"crew finish and disconnect fallback OK");
  }
  manager.setHeistActive(job.vessel,false);
}
manager.dispose();

// A-seajobs (41.9/41.10 live): the same jobs as real jobs in the game, through the 37.5 bridge (scripts/sea-jobs-harness.mjs)
const { runSeaJobsCheck } = await import("./sea-jobs-harness.mjs");
const liveFails = await runSeaJobsCheck(["anchorage-job", "iron-tide", "lucky-current"], "41.9 ships");
console.log(liveFails ? `\n${liveFails} live sea-job check(s) failed` : "\nall live sea-job checks passed");
process.exit(liveFails ? 1 : 0);
