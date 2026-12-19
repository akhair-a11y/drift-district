// R54–56. Use real menu input, vehicle damage and gunshot handling on both maps.
import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const { net } = m["00"], V = m["04"], P = m["05"], C = m["18"], N = m["23"], L = m["14"];
const { law } = m["11"], { pl } = C;
ui.menuCtl.current = { isOpen: true, open() {}, close() {} };
ui.msgRef.current = { style: {} };
function type(code, target = {}) {
  for (const key of code) m["33"].onKeyDown({key, code: "Key" + key.toUpperCase(), target, preventDefault() {}});
}
P.session.mode = "foot";
V.set_car(V.ownCar);
const racers = () => V.vehicles.filter(v => v.cheatRacer);
type("racer", {tagName:"INPUT"});
assert.equal(racers().length, 0);
type("RACER");
const [v] = racers();
assert(v, ui.msgRef.current.textContent);
assert(v.spec.maxSpd > V.HANDLING.super.maxSpd && v.spec.engine > V.HANDLING.super.engine && v.mods.nitro);
assert(v.pos.distanceTo(P.player.pos) >= 5 && v.pos.distanceTo(P.player.pos) < 45);
m["10"].damageVehicle(v, 80, v.pos.x, v.pos.z);
assert.equal(v.health, 80);
type("racer");
assert.equal(racers().length, 1);
assert(!V.vehicles.includes(v));
law.stars = 5; law.heat = 100; law.contact = true; law.reports.push({t:1,h:60});
type("leavemealone");
assert.equal(law.stars + law.heat + law.reports.length, 0);
assert(!law.contact);
type("zzzIamGod");
assert(C.god);
type("iamgod");
assert(!C.god);
const peer = {id:"peer",name:"Other"}, out = [];
Object.assign(net, {state:"on",id:"self",host:"self",ws:{readyState:1,send(s){out.push(JSON.parse(s));}}});
net.peers.set(peer.id,peer);
const pos = P.player.pos.clone();
const hit = {kind:"ped",obj:{peer,remote:true,pvp:true,pos},point:pos.clone()};
type("myballs");
const receive = o => N.netMsg({...o, t:"d", f:peer.id});
receive({k:"returnShot",shot:1});
assert.equal(pl.hp,100);
C.applyHit(hit,12,{x:0,z:1},true);
const shot = out.pop();
assert(shot.shot && shot.gunshot);
receive(shot);
assert.equal(pl.hp,100);
const reply = out.pop();
assert.equal(reply.k,"returnShot");
receive(reply);
assert.equal(pl.hp,0);
assert(L.overlayT>0);
assert.equal(ui.msgRef.current.textContent,"Your balls been tickled");
L.set_overlayT(0); pl.hp=100;
receive(reply);
assert.equal(pl.hp,100);
receive({k:"pvp",d:5,dx:0,dz:1});
assert.equal(pl.hp,95);
type("myballs");
receive(shot);
assert.equal(pl.hp,83);
assert.equal(out.length,0);
console.log("Menu codes, racer stats, police reset, shot return, message, replay guard and toggle passed");

net.state = "off"; net.ws = null; net.peers.clear();
pl.hp = 100;
type("iamgod");
assert.equal(pl.hp, 1000);
C.playerHurt(100,0,0);
assert.equal(pl.hp,900);
const seen = new Set();
for (let i=0;i<C.WEAPONS.length;i++) {
  m["20"].cycleWeapon();
  seen.add(C.curW().id);
}
assert.equal(seen.size,C.WEAPONS.length);
m["20"].selectWeapon(C.WI.rpg);
assert.equal(C.curW().id,"rpg");
pl.inv.rpg.res = 0;
for (let i=0;i<4;i++) {
  m["19"].playerFire();
  assert.equal(pl.inv.rpg.mag,1);
  assert.equal(pl.reloadT,0);
}
type("iamgod");
assert.equal(pl.hp,90);
console.log("10x HP, reversible damage, every weapon and unlimited rockets passed");

const { NEWMAP } = await import("../src/game/map-mode.js");
if (NEWMAP) {
  const { LAKES, SEA_Y } = await import("../src/game/world-plan.js");
  const { landHeightAt } = m["02"];
  const car = V.ownCar, dt = 1 / 60;
  const lake = LAKES[0].poly, [x,z] = lake[0];
  const dx = lake.reduce((s,p)=>s+p[0],0)/lake.length-x;
  const dz = lake.reduce((s,p)=>s+p[1],0)/lake.length-z;
  const len = Math.hypot(dx,dz), fx = dx/len, fz = dz/len;
  P.session.mode="drive";
  car.pos.set(x-fx*12,landHeightAt(x-fx*12,z-fz*12,50),z-fz*12);
  car.heading = Math.atan2(fx,fz); car.lastGH=car.pos.y;
  car.vel.set(fx*8,0,fz*8);
  type("floatywheels");
  const drive = () => {
    m["00"].camera.position.copy(car.pos);
    m["34"].simVehicle(car,dt,{f:true,steer:0});
  };
  let wetFrames=0;
  for (let i=0;i<300 && wetFrames<60;i++) {
    drive();
    if (Math.abs(car.pos.y-SEA_Y)<.02 && !car.airborne) wetFrames++;
  }
  console.log("lake approach",wetFrames,"frames on surface");
  assert.equal(wetFrames,60);
  assert(car.floatOn && !car.flooded && car.vel.length()>8 && car.foam>=0);
  for (const w of car.wheels) assert(Math.abs(Math.abs(w.g.rotation.z)-Math.PI/2)<.001);
  const offshore = car.pos.clone();
  car.heading += Math.PI;
  car.vel.set(-fx*10,0,-fz*10);
  for (let i=0;i<160 && car.pos.y<SEA_Y+1;i++) drive();
  assert(car.pos.y>SEA_Y+.5 && !car.flooded, "climb back onto the bank");
  const { BRIDGES } = await import("../src/game/world-bridges.js");
  const bridge = BRIDGES.find(b=>b.kind==="road");
  car.pos.set(bridge.x, bridge.top, bridge.z);
  car.lastGH=bridge.top; car.vel.set(0,0,0); car.vy=0;
  drive();
  assert(Math.abs(car.pos.y-bridge.top)<.2, "bridge deck still supports the car");
  car.pos.copy(offshore); car.lastGH=SEA_Y; car.vy=0;
  type("floatywheels");
  for (let i=0;i<115;i++) m["34"].simVehicle(car,dt,{steer:0});
  assert(!car.floatOn && car.flooded);
  for (const w of car.wheels) assert.equal(Math.abs(w.g.rotation.z),0);
  console.log("Fold, water driving, wake, unfold and normal flooding passed");
}
