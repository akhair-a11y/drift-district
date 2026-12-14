// Cars and bikes tilt with the ground (fix Dec 14, 2026: "when you go up the ramp, it's not tilting like an actual
// car"), headless, real game code:
//  1. driving up a stunt ramp, the car pitches nose-up to the ramp's angle (within 2.5 degrees) with no roll, and
//     sits level again on the flat road before it;
//  2. the same for a bike;
//  3. driving up the parking garage's first ramp, the pitch follows the ramp's (eased) slope under the axles;
//  4. a car parked across a stunt ramp rolls to the ramp's angle and doesn't pitch;
//  5. off the top of a ramp it keeps its nose-up angle at first, then levels out in the air;
//  6. online: a friend's car on a ramp tilts the same (same function, their own copy of the city).
// Exit code 1 on any failure.   npm run check:tilt
import { bootGame } from "./headless.mjs";
import { readFileSync } from "node:fs";

const m = await bootGame();
const V = m["04"], P = m["05"], S = m["35"], I = m["06"], B = m["02"];
const { DECKS, surfaceY } = await import("../src/game/decks.js");
const { groundTilt } = await import("../src/game/ground-tilt.js");
const { buildRemoteVehicle } = await import("../src/game/31-online-sync.js");
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const deg = (r) => (r * 180 / Math.PI).toFixed(1);
let t = 0;
const step = () => { t += 1 / 60; S.step(1 / 60, t); };
const calm = () => { const W = m["11"].law; W.stars = 0; W.heat = 0; W.reports.length = 0; m["18"].pl.hp = 100; };
const keys = I.keys;
for (let k = 0; k < 30; k++) step();
P.session.mode = "drive";
function place(v, x, z, y, head) { v.pos.set(x, y, z); v.vel.set(0, 0, 0); v.vy = 0; v.heading = head; v.lastGH = y; v.steer = 0; v.airborne = false; v.health = 100; v.wreck = false; v.gTP = v.gTR = 0; }
// a long stunt ramp with clear road in front of it
const R = [...B.ramps].sort((a, b) => b.l - a.l)[0];
const ang = Math.atan2(R.h, R.l);
const fx = Math.sin(R.yaw), fz = Math.cos(R.yaw);
const along = (v) => (v.pos.x - R.x) * fx + (v.pos.z - R.z) * fz;
function rampRun(v, label) {
  V.set_car(v);
  place(v, R.x - fx * 14, R.z - fz * 14, 0, R.yaw);
  let flatWorst = 0, onP = [], onR = 0, air = null, airLater = null, f = 0;
  while (f++ < 60 * 12) {
    calm();
    const vf = v.vel.x * fx + v.vel.z * fz;
    keys.f = vf < 6; keys.b = false;
    let err = R.yaw - v.heading; err = Math.atan2(Math.sin(err), Math.cos(err));
    keys.l = err > 0.02; keys.r = err < -0.02;
    step();
    const s = along(v), p = -v.group.rotation.x, r = v.group.rotation.z;
    if (s < -6) flatWorst = Math.max(flatWorst, Math.abs(p), Math.abs(r));
    if (s > R.l * 0.35 && s < R.l * 0.65 && !v.airborne) { onP.push(p); onR = Math.max(onR, Math.abs(r)); }
    if (s > R.l && v.airborne && air == null) { air = p; airLater = f + 50; }
    if (airLater && f === airLater) { airLater = -p; break; }
    if (s > R.l + 25) break;
  }
  keys.f = keys.l = keys.r = false;
  const mean = onP.length ? onP.reduce((a, b) => a + b, 0) / onP.length : NaN;
  if (flatWorst > 0.01) fail(`${label}: tilted ${deg(flatWorst)} deg on the flat road`);
  if (!onP.length) fail(`${label}: never drove up the ramp`);
  else if (Math.abs(mean - ang) > 0.044) fail(`${label}: pitched ${deg(mean)} deg on a ${deg(ang)} deg ramp`);
  if (onR > 0.03) fail(`${label}: rolled ${deg(onR)} deg driving straight up the ramp`);
  console.log(`${label}: ${deg(ang)} deg ramp -> nose up ${deg(mean)} deg (roll ${deg(onR)}), level on the road (${deg(flatWorst)})` + (air != null ? `; left the top at ${deg(air)} deg` : ""));
  return { air, airLater: typeof airLater === "number" && airLater < 0 ? -airLater : null };
}

/* 1, 5. a car up a stunt ramp, then off the top */
const car = V.ownCar;
const r1 = rampRun(car, "car");
if (r1.air == null) console.log("  (it didn't leave the ground at the top at this speed)");
else {
  if (r1.air < ang * 0.6) fail(`off the top the car's nose dropped to ${deg(r1.air)} deg at once`);
  if (r1.airLater != null && !(r1.airLater < r1.air)) fail("in the air the car never levels out");
}

/* 2. a bike */
const TT = m["07"].TTYPES.find((ty) => ty.bike);
const bike = TT && V.buildFromTraffic(TT, 0x3366aa);
if (!bike || !bike.isBike) fail("couldn't build a bike to test");
else { if (!V.vehicles.includes(bike)) V.vehicles.push(bike); rampRun(bike, "bike"); }

/* 3. the parking garage's first ramp */
const gr = DECKS.filter((d) => d.ya !== d.yb).sort((a, b) => a.ya - b.ya)[0];
if (!gr) fail("no garage ramp found");
else {
  V.set_car(car);
  const ax = gr.alongX, lo = gr.ya < gr.yb;
  const x0 = (gr.x0 + gr.x1) / 2, z0 = (gr.z0 + gr.z1) / 2;
  const L = ax ? gr.x1 - gr.x0 : gr.z1 - gr.z0;
  const dir = (gr.from === (ax ? gr.x0 : gr.z0)) === lo ? 1 : -1;   // which way is up
  const head = ax ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (dir > 0 ? 0 : Math.PI);
  const hx = Math.sin(head), hz = Math.cos(head);
  let worst = 0, n = 0;
  for (const u of [-0.25, -0.1, 0, 0.1, 0.25]) {
    const x = x0 + hx * u * L, z = z0 + hz * u * L, y = surfaceY(gr, x, z);
    place(car, x, z, y, head);
    car.vel.set(hx * 3, 0, hz * 3);
    for (let k = 0; k < 20; k++) { calm(); keys.f = true; step(); }
    keys.f = false;
    const a = car._axles.a, X = car.pos.x, Z = car.pos.z;
    const want = Math.atan2(surfaceY(gr, X + hx * a, Z + hz * a) - surfaceY(gr, X - hx * a, Z - hz * a), 2 * a);
    worst = Math.max(worst, Math.abs(-car.group.rotation.x - want)); n++;
  }
  if (worst > 0.044) fail(`garage ramp: pitch off the ramp's slope by ${deg(worst)} deg`);
  else console.log(`garage ramp (${deg(Math.atan2(Math.abs(gr.yb - gr.ya), L))} deg average, steeper mid-ramp): pitch follows the slope under the axles within ${deg(worst)} deg`);
}

/* 4. parked across a stunt ramp */
{
  V.set_car(car);
  const s = R.l * 0.5, x = R.x + fx * s, z = R.z + fz * s;
  place(car, x, z, B.groundHeightAt(x, z, 5), R.yaw + Math.PI / 2);
  for (let k = 0; k < 40; k++) { calm(); step(); }
  const p = -car.group.rotation.x, r = car.group.rotation.z;
  if (Math.abs(Math.abs(r) - ang) > 0.044 || Math.abs(p) > 0.03) fail(`parked across the ramp: roll ${deg(r)} deg, pitch ${deg(p)} deg (ramp ${deg(ang)})`);
  else console.log(`parked across the ramp: rolls ${deg(Math.abs(r))} deg, pitch ${deg(p)}`);
}

/* 6. online */
{
  const src = readFileSync(new URL("../src/game/31-online-sync.js", import.meta.url), "utf8");
  if (!/groundTilt\(v, dt/.test(src)) fail("friends' cars aren't tilted with the ground (31-online-sync.js)");
  const rv = buildRemoteVehicle({ k: "own", c: 0xff0000 });
  const s = R.l * 0.5;
  rv.pos.set(R.x + fx * s, (s / R.l) * R.h, R.z + fz * s); rv.heading = R.yaw;
  for (let k = 0; k < 30; k++) groundTilt(rv, 1 / 60, false);
  if (Math.abs(-rv.group.rotation.x - ang) > 0.044) fail(`a friend's car on the ramp pitches ${deg(-rv.group.rotation.x)} deg (ramp ${deg(ang)})`);
  else console.log(`online: a friend's car on the ramp pitches ${deg(-rv.group.rotation.x)} deg`);
}

if (bad) { console.log(`tilt: ${bad} failure(s)`); process.exit(1); }
console.log("tilt: all good");
process.exit(0);
