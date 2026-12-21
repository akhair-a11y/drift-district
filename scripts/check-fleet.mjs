import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const game = await bootGame();
const traffic = game["07"], vehicles = game["04"];
const { carModel } = await import("../src/game/car-model.js");
const { simVehicle } = await import("../src/game/34-vehicle-physics.js");
assert.ok(Math.abs(traffic.TTYPES.reduce((n,t)=>n+t.weight,0)-1)<1e-9);
for (const key of ["luxury","trail"]) {
  const t = traffic.TTYPES.find(t=>t.name===key);
  assert.ok(t.weight>0 && traffic.TSHAPE[key].neu);
  const v = vehicles.buildFromTraffic(t,0x232a37);
  const parts = carModel(key);
  assert.equal(v.cm.key,key);
  assert.equal(v.spec.sound,key);
  assert.equal(v.doors.length,4);
  assert.ok(!v.twoSeater);
  for (const d of v.doors) {
    const name="Door"+(d.hingeZ>0?"F":"R")+(d.side>0?"L":"R");
    assert.equal(d.skin.geometry,parts[name].geo);
    assert.ok(parts[name+"Win"]);
    d.skin.geometry.computeBoundingBox();
    const delta=Math.abs(d.pivot.position.z-d.skin.geometry.boundingBox.max.z);
    assert.ok(delta<.04,key+" "+name+" hinge offset "+delta);
  }
  vehicles.set_car(v);
  game["05"].session.mode="drive";
  v.pos.copy(vehicles.ownCar.pos);
  const start=v.pos.clone();
  for(let i=0;i<30;i++) simVehicle(v,1/60,{f:true,steer:0});
  assert.ok(v.pos.distanceTo(start)>.1,key+" did not drive");
  console.log(key,"traffic, four hinged doors, glass, engine and acceleration OK");
}
