// Exercise the real player entry path and inspect the generated draw buffer.
import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const { camera, scene } = m["00"];
const { player, session } = m["05"];
const { WATER_Y:y, splash } = await import("../src/game/water.js");
const { BOAT_TYPES } = await import("../src/game/boat.js");
const { stepWaterFx, boatFoam } = await import("../src/game/water-fx.js");
const fx = () => scene.getObjectByName("Water spray and foam");
function bounds() {
  const mesh = fx();
  assert(mesh?.visible);
  const geo = mesh.geometry, n = geo.drawRange.count/6*4;
  const {position,color} = geo.attributes;
  assert(n>0 && n<=position.count && color.itemSize===4);
  let height=0, width=0, length=0;
  for (let i=0;i<n;i++) {
    const x=position.getX(i), z=position.getZ(i), h=position.getY(i);
    assert(Number.isFinite(x+z+h+color.getW(i)));
    height=Math.max(height,h-y);
    width=Math.max(width,Math.abs(x-60));
    length=Math.max(length,Math.abs(z-420));
  }
  return {height,width,length,n};
}
function expire() { stepWaterFx(4); assert(!fx()?.visible); }
camera.position.set(60,y+3,420);
session.mode="foot";
player.pos.set(60,y+8,420);
player.air={vx:0,vy:-2,vz:0,t:.4,jump:true,noChute:true,chute:false,hbPrev:true,openT:0};
for(let i=0;i<180 && !player.swim;i++) m["35"].step(1/60,i/60);
assert(player.swim);
stepWaterFx(.2);
const jump=bounds();
assert(jump.height>.65);
stepWaterFx(.75);
const ring=bounds();
assert(ring.width>jump.width && ring.height<jump.height);
expire();
splash(60,y,420,6,.4);
stepWaterFx(.2);
assert(bounds().height<jump.height);
expire();
const v={bt:BOAT_TYPES.speed,heading:0,pos:{x:60,y,z:420},vel:{x:0,z:0}};
camera.position.set(60,y+3,420);
function cruise(speed,hz) {
  v.foamTrack=null;
  v.vel.z=speed;
  for(let i=0;i<=hz;i++) {
    v.pos.z=420-speed*(1-i/hz);
    boatFoam(v,y);
    stepWaterFx(1/hz);
  }
}
cruise(0,30);
assert(!fx().visible);
cruise(5,30);
const slow=bounds();
expire();
cruise(28,30);
const fast=bounds();
assert(fast.length>slow.length && fast.width>slow.width && fast.height>slow.height);
expire();
cruise(28,60);
assert(Math.abs(bounds().length-fast.length)<2);
const batch=fx();
for(let i=1;i<=30;i++) {
  v.heading=i*Math.PI/60;
  v.vel.x=28*Math.sin(v.heading); v.vel.z=28*Math.cos(v.heading);
  v.pos.x+=v.vel.x/60; v.pos.z+=v.vel.z/60;
  boatFoam(v,y); stepWaterFx(1/60);
}
assert(bounds().width>8 && bounds().length>24);
assert.equal(fx()===batch,true);
expire();
camera.position.set(0,0,0);
cruise(28,30);
assert(!fx().visible);
console.log("Water impacts, spreading rings, speed, turning, frame rates, distance and cleanup passed", {jump,slow,fast});
