// Run the live boat and law code on open water, including a hidden diver and a beach handoff.
import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const G = await import("../src/game/coast-guard.js");
const B = await import("../src/game/boat.js");
const W = await import("../src/game/water.js");
const V = m["04"], P = m["05"], { law } = m["11"];
const patrol = () => V.vehicles.filter(v=>v.guard);
const dt = 1/30;
if (!B.BOATS.length) { console.log("Old map has no marine response"); process.exit(0); }
const boat = B.BOATS[0];
P.session.mode = "drive"; V.set_car(boat);
boat.pos.set(60,W.WATER_Y,520);
boat.vel.set(0,0,0);
const idle = performance.now();
for (let i=0;i<1000;i++) G.updateGuard(dt);
console.log("off duty", (performance.now()-idle)/1000, "ms per tick");
assert.equal(patrol().length,0);
law.stars = 5;
let seen = false, closest = 1e3;
function move() {
  const n = G.updateGuard(dt);
  for (const v of patrol()) {
    B.simBoat(v,dt,v.guard.input);
    assert.ok(W.waterAt(v.pos.x,v.pos.z)?.kind === "sea");
    assert.ok(Number.isFinite(v.heading));
    closest = Math.min(closest,v.pos.distanceTo(boat.pos));
  }
  seen ||= !!(n & 2);
}
const t = performance.now();
for (let j=0;j<450;j++) move();
console.log("two-boat pursuit", (performance.now()-t)/450,"ms per tick",closest,"m closest",patrol().length, "launches");
assert.equal(patrol().length,2);
assert.ok(seen && closest > 8 && closest < 25);
assert.ok(boat.health < 100);
P.session.mode = "foot"; P.player.swim = {vy:0,t:1};
P.player.pos.set(60,W.WATER_Y-2.5,520);
assert.equal(G.updateGuard(dt) & 2,0);
assert.ok(patrol().every(v=>!v.sirenOn));
P.player.swim = null; P.player.pos.set(60,0,450);
for(let i=0;i<400;i++) move();
assert.equal(patrol().length,0);
law.stars=1; P.player.pos.set(60,W.WATER_Y-1.35,520); P.player.swim = {vy:0,t:2};
closest = Infinity;
for(let i=0;i<450;i++) move();
console.log("swimmer clearance",closest);
assert.ok(closest > 8);
assert.equal(patrol().length,1);
const cruiser = patrol()[0];
assert.ok(cruiser.sirenOn);
assert.ok(cruiser.lbR.emissiveIntensity > 1 || cruiser.lbB.emissiveIntensity > 1);
m["14"].clearPolice();
assert.equal(patrol().length,0);
boat.wreck=true; boat.health=0; boat.burnT=0;
for(let i=0;i<300;i++) {
  B.simBoat(boat,dt,null); m["10"].vehicleFx(boat,dt);
}
const water = W.waterAt(boat.pos.x,boat.pos.z);
assert.ok(boat.pos.y < W.WATER_Y - 1 && boat.pos.y >= water.bed);
assert.equal(boat.waterMask.visible,false);
B.boatHome(boat);
assert.ok(!boat.wreck && boat.waterMask.visible && boat.health===100);
console.log("Coast Guard, diving, recall, sinking and recovery passed");
