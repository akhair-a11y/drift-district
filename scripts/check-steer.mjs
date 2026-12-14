// check:steer — the steering of the car you drive is at least as quick as before stage 13 (Dec 14: Abdallah found it
// "hard and stiff" after stage 13). The same physics code (simVehicle) runs each class twice from the same start:
// "old" = a car you aren't driving (it keeps the handling everything had before stage 13), "new" = your car.
// Compared: time to full lock, and how far the car turns with full lock held 0.5 s and 1 s from 30, 60 and 100 km/h
// (plus the low-speed turning circle). New must turn at least 97 % as far as old, everywhere. Exit 1 on failure.
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], P = m["34"], L = m["01"], T = m["07"];
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
L.gridMap.clear();
const ground = m["02"].groundHeightAt;
const SPOT = { x: 0, z: 0 };
{
  let best = null;
  for (let x = -L.HALF + 40; x < L.HALF - 40 && !best; x += 7)
    for (let z = -L.HALF + 40; z < L.HALF - 200 && !best; z += 11) {
      let flat = true;
      for (let dx = -60; dx <= 60 && flat; dx += 4) for (let dz = -60; dz <= 60; dz += 4) if (Math.abs(ground(x + dx, z + dz)) > 0.01) { flat = false; break; }
      if (flat) best = { x, z };
    }
  if (!best) { console.error("no flat ground found"); process.exit(1); }
  Object.assign(SPOT, best);
}
const DT = 1 / 60;
const inp = () => ({ f: false, b: false, hb: false, steer: 0, nitro: false, mthr: 0 });
const other = V.buildFromTraffic(T.TTYPES.find((t) => t.name === "sedan"), 0x888888);
function start(v, mine, speed) {
  V.set_car(mine ? v : other);
  v.pos.set(SPOT.x, 0, SPOT.z); v.heading = 0; v.vel.set(0, 0, speed); v.vy = 0; v.steer = 0; v.airborne = false; v.lastGH = 0;
  v.health = 100; v.wreck = false; v.racing = false; v.thrS = speed > 0 ? 1 : 0; v.brkS = 0; v.gripK = 1; v.ai = v.ai || null;
}
// full lock (left) from a steady speed, throttle held to keep the speed: heading after 0.5 s and 1 s, time to full lock
function turn(v, mine, kmh) {
  start(v, mine, kmh / 3.6);
  const i = inp(); i.steer = 1; let h5 = 0, lockT = 0;
  for (let k = 1; k <= 60; k++) {
    i.f = (v.vel.length() * 3.6) < kmh;
    P.simVehicle(v, DT, i);
    if (!lockT && v.steer > 0.99) lockT = k * DT;
    if (k === 30) h5 = v.heading;
  }
  return { h5: Math.abs(h5), h1: Math.abs(v.heading), lockT };
}
const builds = [["Ayan GT", () => V.ownCar]];
for (const n of ["sedan", "super", "suv", "van", "truck", "bus", "bike"]) builds.push([n, () => V.buildFromTraffic(T.TTYPES.find((t) => t.name === n), 0x3366aa)]);
const rows = [];
for (const [name, make] of builds) {
  const v = make();
  for (const kmh of [30, 60, 100]) {
    const o = turn(v, false, kmh), n = turn(v, true, kmh);
    rows.push(`${name.padEnd(8)} ${String(kmh).padStart(3)} km/h  0.5 s: old ${(o.h5 * 57.3).toFixed(0).padStart(3)}° new ${(n.h5 * 57.3).toFixed(0).padStart(3)}°   1 s: old ${(o.h1 * 57.3).toFixed(0).padStart(3)}° new ${(n.h1 * 57.3).toFixed(0).padStart(3)}°   full lock: old ${o.lockT.toFixed(2)} s new ${n.lockT.toFixed(2)} s`);
    if (n.h5 < o.h5 * 0.97 || n.h1 < o.h1 * 0.97) fail(`${name} at ${kmh} km/h turns less than before stage 13 (1 s: ${(n.h1 * 57.3).toFixed(0)}° vs ${(o.h1 * 57.3).toFixed(0)}°)`);
    if (n.lockT > o.lockT + 0.02) fail(`${name}: the wheel takes ${n.lockT.toFixed(2)} s to full lock (was ${o.lockT.toFixed(2)} s)`);
  }
  if (v !== V.ownCar) V.disposeVehicle(v);
}
console.log(rows.join("\n"));
if (failed) console.error(`steer: ${failed} problem(s)`); else console.log("steer: as quick as before stage 13 at 30, 60 and 100 km/h, every class");
process.exit(failed ? 1 : 0);
