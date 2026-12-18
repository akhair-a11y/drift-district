// Stage 20.4. Seeded incidents with real emergency vehicles, crew and street geometry.
import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const m = await bootGame();
const V = m["04"], T = m["07"], P = m["08"], S = m["15"];
const { NEWMAP } = await import("../src/game/map-mode.js");
const { wetStep, roadY } = await import("../src/game/road-surface.js");
const { ui } = await import("../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open() {}, close() {} };
V.set_car(V.ownCar);
const dt = 1 / 60;
let time = 0;
function step() { m["35"].step(dt, time += dt); }
for (let i = 0; i < 20; i++) step();
const [patient, other] = P.peds.filter(p => !p.cop && !p.mg && !p.seat);
function injure(p, pos) {
  p.pos.copy(pos); p.state = "down"; p.ko = true; p.koT = 0; p.timer = 0; p.vel.set(0,0,0);
}
const { nearestRoad, NET, lanePoint } = await import("../src/game/road-net.js");
const { simVehicle } = await import("../src/game/34-vehicle-physics.js");
const q = nearestRoad(T.focusPos.x, T.focusPos.z, 125, i => NET.edges[i].len < 40);
const edge = NET.edges[q.e];
function point(offset) {
  const {x,z} = lanePoint(edge, 1, edge.len / 2 + offset, 0);
  return T.focusPos.clone().set(x, NEWMAP ? roadY(x,z) : 0, z);
}
const scene = point(17);
assert(scene.distanceTo(T.focusPos) < 160);
injure(patient, scene);
const fire = V.buildEmergency("fire");
fire.pos.copy(point(-17)); fire.wreck = true; fire.burnT = 2;
S.svc.t = 0;
for (let i = 0; i < 5 && (!patient.emsBy || !V.vehicles.some(v => v.kind === "fire" && v.ai)); i++) {
  S.svc.t = 0; S.updateServices(dt);
}
const ambulance = patient.emsBy, truck = V.vehicles.find(v => v.kind === "fire" && v.ai);
assert(ambulance && truck, "both incidents dispatched");
S.updateServices(dt);
assert(ambulance.siren && truck.siren);
function response(v, start) {
  // Stage each unit on the final approach, then use its real steering, brakes and worker.
  v.pos.copy(start); v.lastGH = v.pos.y;
  v.heading = Math.atan2(v.ai.target.x - start.x, v.ai.target.z - start.z);
  let parked, worked = false;
  for (let i = 0; i < 20*60 && v.ai.phase !== "leave"; i++) {
    const input = S.serviceInput(v, dt);
    if (v.ai.phase === "work") {
      assert(input.hb && !input.b && !v.siren, "crew parked without reverse");
      if (!parked) {
        parked = v.pos.clone();
        if (v === ambulance) injure(other, point(8));
      }
      assert(v.pos.distanceTo(parked) < .2, "no rolling");
      const p = v.ai.worker;
      assert(p && (!NEWMAP || !wetStep(p.pos.x,p.pos.z)));
      S.updateWorker(p,dt);
      if (p.workT > 1 && (v === truck || p.seat > 0)) worked = true;
    }
    simVehicle(v,dt,input);
    S.updateServices(dt);
    assert(!other.emsBy, "no duplicate dispatch");
  }
  console.log(v.kind, v.pos, v.ai.phase, worked);
  assert(worked && v.ai.phase === "leave" && !v.ai.worker && !v.siren);
  assert(S.serviceInput(v,dt).f, "drives away");
}
response(ambulance,point(-12));
assert(patient.revived && !patient.ko && !patient.emsBy);
other.ko = false;
response(truck,point(12));
assert.equal(fire.burnT,60);
// Regression: the old 60 m shortcut cut across a block and stuck at a wall.
const home = T.focusPos.clone(); home.z += 10;
const start = NEWMAP ? [-41.14,-166.9] : [26,-267];
injure(patient, home);
const a = S.spawnService("ems",home);
a.pos.set(start[0],0,start[1]); a.ai.subject = patient; patient.emsBy = a;
a.heading = Math.atan2(home.x-a.pos.x,home.z-a.pos.z);
for(let i=0;i<55*60;i++) {
  simVehicle(a,dt,S.serviceInput(a,dt));
  S.updateServices(dt);

  if(a.ai.phase !== "go") break;
}
assert.equal(a.ai.phase, "work", "navigates from the far junction to the starting block");
const crew = a.ai.worker;
a.ai.active = false;
S.updateServices(dt);
assert(!crew.worker && !a.siren && !patient.emsBy && patient.ko, "theft interrupts treatment");

const replacement = S.spawnService("ems", home);
assert(replacement);
replacement.ai.subject = patient;
patient.emsBy = replacement;
if (NEWMAP) {
  const { PLAY } = await import("../src/game/01-city-layout.js");
  const sea = home.clone().set(0, 0, PLAY.z1 - 20);
  assert(wetStep(sea.x, sea.z));
  assert.equal(S.spawnService("fire", sea), null);
  const dry = replacement.pos.clone();
  replacement.pos.copy(sea);
  S.updateServices(dt);
  assert(replacement.pos.equals(dry), "shore guard recovers after impact");
}
T.focusPos.x += 500;
S.updateServices(dt);
assert(!V.vehicles.includes(replacement) && !patient.emsBy, "culling releases the patient");
console.log("Emergency response passed", NEWMAP ? "island" : "grid");
