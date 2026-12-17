// R33. Use the real car and pedestrian state machines on the race HQ block.
import assert from "node:assert/strict";
import { bootGame } from "./headless.mjs";
const m = await bootGame();
m["35"].step(1 / 60, 0);
const { counters } = await import("../src/game/race-frontage.js");
const { RHQ, RACE } = await import("../src/game/26-race-core.js");
const { visitCounter, stepLife, endLife } = await import("../src/game/ped-life.js");
const { PARK_SPOTS } = await import("../src/game/parking-spots.js");
const { simVehicle } = await import("../src/game/34-vehicle-physics.js");
const { cityMeshes } = await import("../src/game/city-kit.js");
const time = await import("../src/game/03-time-weather.js");
const { NET, nearestRoad } = await import("../src/game/road-net.js");
const { colliders } = await import("../src/game/01-city-layout.js");
const dt = 1 / 60;
assert.equal(counters.length, 2);
const setHour = hour => { time.set_tod(hour); time.updateEnvironment(dt); };
setHour(12);
function customer(stop) {
  const p = { state: "walk", seat: 0, heading: 0, walkSpd: 1.4, pos: m["04"].car.pos.clone(), target: m["04"].car.pos.clone() };
  const r = nearestRoad(stop.x, stop.z, 25), e = NET.edges[r.e];
  assert.ok(e.walk > 0);
  const f = (e.w + e.walk) / (2 * r.d);
  p.pos.set(r.x + f * (stop.x - r.x), 0, r.z + f * (stop.z - r.z));
  p.target.copy(p.pos); p.target.z += 5;
  return p;
}
for (const stop of counters) {
  const w = stop.wall;
  assert.ok(w.z1 < RHQ.z0 - 0.3 || w.z0 > RHQ.z1 + 0.3);
  assert.ok(w.x0 >= RHQ.x0 && w.x1 < RHQ.x1);
  for (const s of PARK_SPOTS) {
    assert.ok(s.x < w.x0 - 2.6 || s.x > w.x1 + 2.6 || s.z < w.z0 - 2.6 || s.z > w.z1 + 2.6, "parking obstructed");
  }
  const p = customer(stop), start = p.pos.clone();
  assert.ok(visitCounter(p), stop.name + " has no customer route");
  assert.equal(stop.by, p);
  assert.equal(visitCounter(customer(stop)), false);
  let waiting = 0;
  for (let i = 0; i < 1800 && p.state !== "walk"; i++) {
    stepLife(p, dt);
    if (p.lpose === "browse" && p.state === "lstand") waiting++;
    for (const c of colliders) if (!c.off && !(c.y0 > 1.7) && c.h > 0.3)
      assert.ok(p.pos.x < c.x0 - 0.25 || p.pos.x > c.x1 + 0.25 || p.pos.z < c.z0 - 0.25 || p.pos.z > c.z1 + 0.25, stop.name + " walker clipped a solid");
  }
  assert.ok(waiting >= 360 && p.state === "walk" && p.pos.distanceTo(start) < 0.25 && !stop.by);
  console.log(stop.name, "customer returned to sidewalk after", Math.round(waiting / 60), "s at counter");
}
const sign = cityMeshes.find(o => o.userData.layer === "sign").material, day = sign.color.r;
setHour(0);
assert.ok(time.nightF > 0.55 && sign.color.r > day);
for (const stop of counters) {
  const p = customer(stop);
  assert.equal(visitCounter(p), stop.coffee);
  endLife(p);
  assert.ok(!stop.by);
}
const v = m["04"].car;
v.pos.set(RHQ.x0 - 10, 0, RACE.ring.z);
v.heading = Math.PI / 2; v.vel.set(7, 0, 0);
let entered = false;
for (let i = 0; i < 260; i++) {
  simVehicle(v, dt, { f: v.vel.length() < 7, steer: 0 });
  if (Math.hypot(v.pos.x - RACE.ring.x, v.pos.z - RACE.ring.z) < RACE.ringR) { entered = true; break; }
}
assert.ok(entered, "garage entrance blocked");
console.log("Race HQ open, parking clear, night lighting and counter hours passed");
