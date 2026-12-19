import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const { nearestRoad } = await import("../src/game/road-net.js");
const { roadY, wetStep } = await import("../src/game/road-surface.js");
const { NEWMAP } = await import("../src/game/map-mode.js");
const { updateArmy } = await import("../src/game/army-response.js");
const { stepTank, tankStats } = await import("../src/game/tank.js");
const { interceptRoad } = await import("../src/game/police-dispatch.js");
if (!NEWMAP) process.exit(0);
const V=m["04"], P=m["05"], {focusPos}=m["07"], {law}=m["11"], car=V.ownCar;
V.set_car(car); P.session.mode="drive";
const army=()=>V.vehicles.filter(v=>v.army);
function park(x,z) {
  const q=nearestRoad(x,z,85);
  car.pos.set(q.x,roadY(q.x,q.z),q.z);
  car.vel.set(0,0,0);
  car.group.position.copy(car.pos);
  focusPos.copy(car.pos); P.player.pos.copy(car.pos);
}
let spread=0;
for(const [x,z] of [[120,-60],[-60,90],[200,-360],[-310,230],[250,145]]) {
  park(x,z);
  law.stars=3;
  const a=m["12"].spawnPolice();
  const b=m["12"].spawnPolice([a]);
  assert.ok(a && b && !wetStep(b.pos.x,b.pos.z));
  const dot=a.pos.clone().sub(car.pos).normalize().dot(b.pos.clone().sub(car.pos).normalize());
  if(dot<0.5) spread++;
  console.log(x,z,"approach separation",Math.round(Math.acos(dot)*180/Math.PI));
  m["14"].clearPolice();
}
assert.ok(spread>=4);
park(120,-60);
for(let j=0;j<240;j++) updateArmy(1/30,[],0);
assert.equal(army().length,0);
law.stars=0; m["11"].addStars(5);
for(let j=0;j<240;j++) updateArmy(1/30,[],1);
assert.equal(army().length,0);
for(let j=0;j<240;j++) updateArmy(1/30,[],0);
assert.equal(army().length,1);
const v=army()[0];
assert.ok(v.isTank && !wetStep(v.pos.x,v.pos.z));
const start=v.pos.clone();
let t=0;
for(let j=0;j<150;j++){
  m["35"].step(1/30,t+=1/30);
  assert.ok(!wetStep(v.pos.x,v.pos.z));
  assert.ok(army().length<=1);
}
console.log("tank travelled",v.pos.distanceTo(start),"m");
assert.ok(v.pos.distanceTo(start)>4);
const { straightLane } = await import("./test-spots.mjs");
const lane = straightLane(80);
v.pos.set(lane.x,lane.y,lane.z); v.heading=lane.h;
v.group.position.copy(v.pos); v.group.rotation.y=lane.h; v.vel.set(0,0,0);
v.turret.cool=0;
car.vel.set(0,0,0);
car.pos.set(lane.x+Math.sin(lane.h)*48,lane.y,lane.z+Math.cos(lane.h)*48);
focusPos.copy(car.pos);
const fired=tankStats.fired;
updateArmy(1/30,[],1);
assert.ok(v.withdraw);
for(let j=0;j<120;j++){
  stepTank(v,1/30);
  updateArmy(1/30,[],0);
}
assert.ok(!v.withdraw);
assert.equal(tankStats.fired,fired+1);
car.pos.set(60,0,520); focusPos.copy(car.pos);
assert.equal(interceptRoad(car.pos,car.vel,[]),null);
law.stars=0;
updateArmy(1/30,[],0);
assert.equal(army().length,0);
console.log("Dispatch checks passed");
