import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const { NEWMAP } = await import("../src/game/map-mode.js");
if (!NEWMAP) process.exit(0);
m["35"].step(1/60,0);
const { shoreStops, shoreCounters } = await import("../src/game/waterfront.js");
const { PARK_SPOTS } = await import("../src/game/parking-spots.js");
const { gpsPlaces } = await import("../src/game/gps.js");
const { visitCounter, endLife } = await import("../src/game/ped-life.js");
const { colliders } = await import("../src/game/01-city-layout.js");
const { NET, nearestRoad } = await import("../src/game/road-net.js");
const { LADDERS, BOAT_SPOTS } = await import("../src/game/boat-docks.js");
const { terrainAt } = await import("../src/game/terrain.js");
const { waterAt } = await import("../src/game/water.js");
const time = await import("../src/game/03-time-weather.js");
time.set_tod(12); time.updateEnvironment(1/60);
const issues=[];
const walls=colliders.filter(c=>c.shore);
const inside=(c,x,z,r)=>x>c.x0-r && x<c.x1+r && z>c.z0-r && z<c.z1+r;
for (const a of walls) {
  for (const c of colliders) if(c!==a && !c.off && c.h>0.25 && c.y0<3 && c.x0<a.x1 && c.x1>a.x0 && c.z0<a.z1 && c.z1>a.z0)
    issues.push(["overlap",a.x0,a.z0,c.x0,c.z0]);
  for (const s of PARK_SPOTS) if(inside(a,s.x,s.z,2.6)) issues.push(["parking",s.x,s.z]);
  for (const s of [...LADDERS,...BOAT_SPOTS]) if(inside(a,s.x,s.z,7)) issues.push(["dock",s.x,s.z]);
  for(const x of [a.x0,a.x1]) for(const z of [a.z0,a.z1]) {
    const q=nearestRoad(x,z,30);
    if(q && q.d<NET.edges[q.e].w/2+0.5) issues.push(["road",x,z,q.d]);
    if(waterAt(x,z)) issues.push(["water",x,z]);
  }
}
const gps=gpsPlaces().filter(p=>p.id.startsWith("shore:"));
assert.equal(gps.length,10);
assert.ok(gps.filter(p=>p.type==="Food").length>=5);
assert.equal(shoreStops.length,13);
for(const stop of shoreStops) {
  const {x,z,face}=stop;
  if (colliders.some(c=>!c.off && c.h>0.25 && c.y0<2 && inside(c,x,z,.42)) || waterAt(x,z)) issues.push(["door",stop.name]);
  if(!shoreCounters.includes(stop)) continue;
  assert.deepEqual(gps.find(p=>p.name===stop.name)?.at(),[x,z]);
  const p={ state:"walk",seat:0,heading:0,walkSpd:1.4,pos:m["04"].car.pos.clone(),target:m["04"].car.pos.clone() };
  p.pos.set(x-2*Math.sin(face),terrainAt(x,z),z-2*Math.cos(face));
  p.target.copy(p.pos); p.target.x+=5;
  if (!visitCounter(p) || p.lspot !== stop) issues.push(["counter",stop.name]);
  endLife(p);
  assert.equal(stop.by,null);
}
console.log(issues);
assert.equal(issues.length,0);
console.log(shoreStops.length,"waterfront sites,",gps.length,"public destinations,",walls.length,"solids clear");
