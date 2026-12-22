import assert from "node:assert/strict";
import { Scene } from "three";
import { buildSaltpanRig } from "../src/game/isles/saltpan-rig.js";
import { OFFSHORE, offshorePrep, offshoreFinale, bargePosition } from "../src/game/missions/data/sea-3.js";
import { completePrep, choosePlan } from "../src/game/missions/sea-chain.js";

const rig = buildSaltpanRig(new Scene());
const {helipad,boatDock,serverTerminal} = rig.points;
function start(id) {
  const job = OFFSHORE[id], options = {token:"test",crewIds:["a","b"],now:0,rng:()=>.25};
  const {chain} = offshorePrep(id,options);
  assert.equal(offshoreFinale(chain,rig.points),null);
  const prep = completePrep(chain,job.prep.id).chain;
  const run = offshoreFinale(choosePlan(prep,job).chain,rig.points);
  let time = 0;
  function step(a,b,n=1) {
    for(let i=0;i<n;i++) run.tick(time+=250,new Map([["a",a],["b",b]]));
  }
  return {...run,step};
}
const rigJob = start("saltpan");
const landing = {...helipad,landed:true};
rigJob.step(landing,{});
assert.equal(rigJob.status().phase,"land");
rigJob.step(landing,landing);
const data = {...serverTerminal,use:true};
rigJob.step(data,boatDock,100);
assert.equal(rigJob.status().download,0);
rigJob.step(data,{...boatDock,defending:true},90);
rigJob.step(data,{...helipad,defending:true},90);
assert.equal(rigJob.status().waves,3);
assert.equal(rigJob.status().phase,"evacuate");
const pilot = {...helipad,heli:1,pilot:true}, gunner = {...helipad,heli:1,gunner:true};
rigJob.step(pilot,{...gunner,heli:2});
assert.equal(rigJob.status().phase,"evacuate");
rigJob.step(pilot,gunner);
rigJob.step({...pilot,x:pilot.x+150},{...gunner,x:pilot.x+150});
assert.equal(rigJob.result().base,70000);
rig.dispose();
console.log("Saltpan landing, interrupted download, three waves and shared air departure OK");

const barge = start("westwater");
const boat = {speedboat:1};
barge.step({onDeck:true,...bargePosition(0)},boat);
assert.equal(barge.status().phase,"drop");
for(let i=0;i<500 && barge.status().barge.x > -297;i++) barge.step({},boat);
const bridge = barge.status().barge;
assert.ok(Math.abs(bridge.z+52)<4);
barge.step({...bridge,onBridge:true,y:bridge.y+5},boat);
barge.step({...bridge,onDeck:true},boat,3);
assert.equal(barge.status().phase,"collect");
for(let i=0;i<3;i++) {
  const runner = {...barge.status().barge,onDeck:true,use:true};
  barge.step(runner,boat);
  const bag = barge.status().loose;
  barge.step(runner,boat);
  assert.deepEqual(barge.status().loose,bag);
  barge.step(runner,{...bag,...boat});
  assert.equal(barge.status().bags,i+1);
}
const pickup = {...barge.status().barge,...boat};
barge.step(pickup,pickup);
assert.equal(barge.result(),null);
barge.step(pickup,{...pickup,blockingPatrol:true});
assert.equal(barge.result().base,41250);
assert.equal(barge.result().split.a,20625);
const missed = start("westwater");
missed.step({},boat,600);
assert.equal(missed.status().phase,"failed");
assert.equal(missed.result(),null);
console.log("Westwater bridge jump, three bags, patrol block, missed run and split OK");

// Last crew member can cover both jobs more slowly after a confirmed disconnect.
const solo = start("westwater");
assert.ok(solo.departed("b",0));
for(let i=0;i<500 && solo.status().barge.x > -297;i++) solo.step({},{});
const point = solo.status().barge;
solo.step({...point,onBridge:true,y:point.y+6},{});
solo.step({...point,onDeck:true},{});
for(let i=0;i<3;i++) {
  solo.step({...solo.status().barge,onDeck:true,use:true},{});
  assert.ok(solo.status().loose);
  solo.step({...solo.status().loose,...boat,blockingPatrol:true},{});
}
solo.step({...solo.status().barge,...boat},{});
assert.deepEqual(solo.result().split,{a:41250});
const alone = start("saltpan");
assert.ok(alone.departed("b",0));
alone.step(landing,{});
for(let i=0;i<4;i++) {
  alone.step({...boatDock,defending:true},{});
  alone.step(data,{},90);
}
assert.equal(alone.status().phase,"evacuate");
alone.step(gunner,{},16);
alone.step(pilot,{});
alone.step({...pilot,x:pilot.x+150},{});
assert.deepEqual(alone.result().split,{a:70000});
console.log("Offshore disconnect fallback OK");

// A-seajobs (41.9/41.10 live): the same jobs as real jobs in the game, through the 37.5 bridge (scripts/sea-jobs-harness.mjs)
const { runSeaJobsCheck } = await import("./sea-jobs-harness.mjs");
const liveFails = await runSeaJobsCheck(["saltpan-rig", "westwater-cut"], "41.10 offshore");
console.log(liveFails ? `\n${liveFails} live sea-job check(s) failed` : "\nall live sea-job checks passed");
process.exit(liveFails ? 1 : 0);
