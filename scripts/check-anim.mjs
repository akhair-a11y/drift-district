// check:anim — the car body's movement on its springs (stage 13.3). Visual only: it must never move the wheels
// or the collision shape. Runs the real physics (simVehicle) on flat ground for a sedan, an SUV and a truck, and checks:
//   the nose dips under hard braking and squats under power, the body leans out of a turn (taller vehicles more),
//   it settles quietly with at most a small overshoot, a landing compresses the springs and they recover,
//   doors swing open in about the old time with a small overshoot and shut with a small bounce,
//   the wheels stay on the chassis, and the extra cost per step is tiny.
import { bootGame } from "./headless.mjs";
import * as People from "../src/game/35b-step-people.js";

const m = await bootGame();
const V = m["04"], P = m["34"], L = m["01"], T = m["07"];
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ok = (msg) => console.log("ok:", msg);
L.gridMap.clear();
const ground = m["02"].groundHeightAt;
const SPOT = { x: 0, z: 0 };
{
  let best = null;
  for (let x = -L.HALF + 40; x < L.HALF - 40 && !best; x += 7)
    for (let z = -L.HALF + 40; z < L.HALF - 400 && !best; z += 11) {
      let flat = true;
      for (let d = -60; d < 420 && flat; d += 3) for (const dx of [-25, 0, 25]) if (Math.abs(ground(x + dx, z + d)) > 0.01) { flat = false; break; }
      if (flat) best = { x, z };
    }
  if (!best) { console.error("no flat stretch found"); process.exit(1); }
  Object.assign(SPOT, best);
}
const DT = 1 / 60;
const inp = () => ({ f: false, b: false, hb: false, steer: 0, nitro: false, mthr: 0 });
const vF = (v) => v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading);
function fresh(make) {
  const v = make();
  V.set_car(v);
  v.pos.set(SPOT.x, 0, SPOT.z); v.heading = 0; v.vel.set(0, 0, 0); v.vy = 0; v.steer = 0; v.airborne = false; v.lastGH = 0;
  v.health = 100; v.wreck = false; v.racing = false; v.thrS = 0; v.brkS = 0; v.gripK = 1;
  v.roll = 0; v.pitch = 0; delete v.rollV; delete v.pitchV; delete v.susV; delete v.susY; delete v.susGH;
  return v;
}
const step = (v, i, n = 1) => { for (let k = 0; k < n; k++) { P.simVehicle(v, DT, i); if (v.pos.z - SPOT.z > 150) { const sp = vF(v); v.pos.set(SPOT.x, 0, SPOT.z); v.heading = 0; v.vel.set(0, 0, sp); } } };
function measure(label, make) {
  const r = { label };
  let v = fresh(make), i = inp();
  // squat under power (first 0.6 s of full throttle)
  i.f = true; let squat = 0;
  for (let k = 0; k < 36; k++) { step(v, i); squat = Math.min(squat, v.body.rotation.x); }
  r.squat = squat;
  // up to 80 km/h, then a hard stop: brake dive
  for (let k = 0; k < 60 * 20 && vF(v) < 22; k++) step(v, i);
  i = inp(); i.b = true; let dive = 0;
  while (vF(v) > 0.3) { step(v, i); dive = Math.max(dive, v.body.rotation.x); }
  r.dive = dive;
  // settle after the stop: count overshoots and time to rest
  i = inp(); let cross = 0, prev = Math.sign(v.pitch), rest = 0;
  for (let k = 0; k < 150; k++) {
    step(v, i);
    const sg = Math.sign(v.pitch); if (Math.abs(v.pitch) > 0.002 && sg !== prev && prev) cross++; if (Math.abs(v.pitch) > 0.002) prev = sg;
    if (!rest && Math.abs(v.pitch) < 0.003 && Math.abs(v.roll) < 0.003 && Math.abs(v.body.position.y) < 0.003) rest = (k + 1) * DT;
  }
  r.settleCross = cross; r.settle = rest || 99;
  // steady turn at about 60 km/h: lean out of the turn
  v = fresh(make); i = inp(); i.f = true;
  for (let k = 0; k < 60 * 20 && vF(v) < 16.7; k++) step(v, i);
  i.steer = 0.6; let lean = 0;
  for (let k = 0; k < 90; k++) { step(v, i); if (vF(v) > 17.5) i.f = false; else i.f = true; lean = Math.max(lean, Math.abs(v.body.rotation.z)); }
  r.lean = lean;
  // the wheels stay put: the body moves, the wheels don't
  const carWheel = v.wheels.find((w) => w.g.parent === v.group);
  r.wheelsOnChassis = v.isBike || (!!carWheel && v.wheels.every((w) => w.g.parent === v.group));
  // landing from 1.5 m at 50 km/h
  v = fresh(make); i = inp(); v.vel.set(0, 0, 14); v.pos.y = 1.5; v.airborne = true; v.vy = 0;
  let minY = 0, landed = -1, k = 0;
  for (; k < 240; k++) { step(v, i); if (landed < 0 && !v.airborne) landed = k; minY = Math.min(minY, v.body.position.y); if (landed >= 0 && k - landed > 90) break; }
  r.land = minY; r.landRest = Math.abs(v.body.position.y);
  // cost of a step
  v = fresh(make); i = inp(); i.f = true; i.steer = 0.3;
  const t0 = performance.now(); step(v, i, 3000); r.us = ((performance.now() - t0) / 3000) * 1000;
  V.disposeVehicle(v);
  return r;
}
const rows = [];
for (const name of ["sedan", "suv", "truck"]) {
  const ty = T.TTYPES.find((t) => t.name === name);
  rows.push(measure(name, () => V.buildFromTraffic(ty, 0x3366aa)));
}
for (const r of rows)
  console.log(`${r.label.padEnd(6)} squat ${r.squat.toFixed(3)}  dive ${r.dive.toFixed(3)}  settle ${r.settle.toFixed(2)} s (${r.settleCross} overshoots)  lean ${r.lean.toFixed(3)}  landing ${r.land.toFixed(3)} m, rest ${r.landRest.toFixed(4)}  ${r.us.toFixed(1)} µs/step`);
for (const r of rows) {
  if (r.dive < 0.015 || r.dive > 0.1) fail(`${r.label}: brake dive ${r.dive.toFixed(3)} rad (want a visible but subtle dip)`);
  if (r.squat > -0.004 || r.squat < -0.09) fail(`${r.label}: squat under power ${r.squat.toFixed(3)} rad`);
  if (r.lean < 0.012 || r.lean > 0.12) fail(`${r.label}: lean in a turn ${r.lean.toFixed(3)} rad`);
  if (r.settleCross > 2 || r.settle > 1.5) fail(`${r.label}: the body keeps bouncing after a stop (${r.settleCross} overshoots, rest after ${r.settle.toFixed(2)} s)`);
  if (r.land > -0.02 || r.land < -0.125) fail(`${r.label}: a landing compresses the springs ${(-r.land).toFixed(3)} m`);
  if (r.landRest > 0.005) fail(`${r.label}: still ${r.landRest.toFixed(3)} m off ride height 1.5 s after landing`);
  if (!r.wheelsOnChassis) fail(`${r.label}: a wheel hangs off the moving body`);
  if (![r.squat, r.dive, r.lean, r.land].every(Number.isFinite)) fail(`${r.label}: the body pose went NaN`);
  if (r.us > 40) fail(`${r.label}: a physics step costs ${r.us.toFixed(1)} µs`);
}
const R = Object.fromEntries(rows.map((r) => [r.label, r]));
if (!(R.suv.lean > R.sedan.lean)) fail(`an SUV should lean more than a sedan (${R.suv.lean.toFixed(3)} vs ${R.sedan.lean.toFixed(3)})`);
if (!failed) ok("brake dive, squat, lean (SUV more than sedan), landings and settling all look right; wheels stay on the chassis");

// doors: open in about the old time with a small swing past, and shut with a small bounce
{
  const d = { pivot: { rotation: { y: 0 } }, side: 1, open: 0, target: 1 };
  let t82 = 0, peak = 0;
  for (let k = 0; k < 90; k++) { People.stepDoor(d, DT); if (!t82 && d.open > 0.82) t82 = (k + 1) * DT; peak = Math.max(peak, d.open); }
  d.target = 0; let bounce = 0, shut = 0, sawZero = false;
  for (let k = 0; k < 90; k++) { People.stepDoor(d, DT); if (d.open === 0) sawZero = true; if (sawZero) bounce = Math.max(bounce, d.open); if (!shut && sawZero && d.open < 0.002 && k > 10) shut = (k + 1) * DT; }
  console.log(`door: 82 % open after ${t82.toFixed(2)} s (old 0.25 s), peak ${(peak * 100).toFixed(0)} %, bounce ${(bounce * 100).toFixed(1)} %, closed for good after ${shut.toFixed(2)} s`);
  if (!t82 || t82 > 0.35) fail(`doors open too slowly (${t82.toFixed(2)} s to 82 %)`);
  if (peak < 1.01 || peak > 1.08) fail(`doors should swing a little past open (peak ${(peak * 100).toFixed(0)} %)`);
  if (bounce < 0.005 || bounce > 0.08) fail(`a shutting door should bounce a little (${(bounce * 100).toFixed(1)} %)`);
  if (!shut || shut > 1) fail("a shut door doesn't come to rest");
  if (!failed) ok("doors swing open with a little overshoot and shut with a small bounce");
}
if (failed) console.error(`anim: ${failed} problem(s)`); else console.log("anim: all good");
process.exit(failed ? 1 : 0);
