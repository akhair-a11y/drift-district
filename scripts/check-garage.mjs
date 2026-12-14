// The drivable parking garage (block 5,8; stage 19.1), in the real game code:
//  1. a car drives in through the entrance, up all three ramps to the roof (level by level), then back down and out
//     the exit; it is always on a floor or ramp (never falls through, never flies up into the slab above);
//  2. the ground floor under the east ramp is open: a car drives the whole exit lane and stays on the ground;
//  3. the rails hold: a car driven at a floor's edge over a ramp stops there and stays on its level, and
//     on the ground nobody drives under the high end of the first ramp;
//  4. a fast run up the first ramp doesn't launch the car into the floor above;
//  5. on foot you walk up the ramps to level 1 and the roof stands under you everywhere;
//  6. the camera stays under the ceiling on levels 1 and 2 (car and on foot).
// Exit code 1 on any failure.   npm run check:garage
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], P = m["05"], S = m["35"], L = m["01"], I = m["06"], C18 = m["18"];
const { landHeightAt } = await import("../src/game/02-city-build.js");
const { ceilingAt, deckAt } = await import("../src/game/decks.js");
const { GARAGE } = await import("../src/game/city-designs.js");
const LV = GARAGE.LV, TOP = 3 * LV;
let bad = 0;
const fail = (msg) => { bad++; if (bad < 30) console.log("FAIL " + msg); };
let t = 0;
const step = () => { t += 1 / 60; S.step(1 / 60, t); };
const calm = () => { const W = m["11"].law; W.stars = 0; W.heat = 0; W.reports.length = 0; C18.pl.hp = 100; };
const { landmarkAt } = await import("../src/game/world-sites.js");
const GL = landmarkAt("5,8"), cx = GL.x, cz = GL.z, W =   // the garage block (stage 27: wherever the new map put it)
  (x, z) => [cx + x, cz + z];
const keys = I.keys, cam = I.camState;
for (let k = 0; k < 30; k++) step();
m["07"].traffic.length = 0; m["08"].peds.length = 0;   // an empty street: a passer-by at the entrance isn't the garage's fault
const car = V.ownCar; V.set_car(car); P.session.mode = "drive";
function place(x, z, y, head) { const [X, Z] = W(x, z); car.pos.set(X, y, Z); car.vel.set(0, 0, 0); car.vy = 0; car.heading = head; car.lastGH = y; car.steer = 0; car.airborne = false; car.health = 100; car.wreck = false; }
// the floor a car should be on at (x, z) given where it was: the surface within reach below
const floorUnder = (x, z, y) => Math.max(0, deckAt(x, z, y + 0.3));
function drive(route, vmax = 7, maxT = 60, watch = null) {
  let i = 0, f = 0, lowest = 0, worst = 0, hits = [];
  while (i < route.length && f < maxT * 60) {
    calm();
    const [tx, tz] = W(route[i][0], route[i][1]);
    const dx = tx - car.pos.x, dz = tz - car.pos.z;
    if (Math.hypot(dx, dz) < 1.8) { hits.push(car.pos.y); i++; continue; }
    let err = Math.atan2(dx, dz) - car.heading; err = Math.atan2(Math.sin(err), Math.cos(err));
    const vf = car.vel.x * Math.sin(car.heading) + car.vel.z * Math.cos(car.heading), tgt = Math.abs(err) > 0.5 ? 3.5 : vmax;
    keys.f = vf < tgt; keys.b = vf > tgt + 1.5; keys.l = err > 0.06; keys.r = err < -0.06;
    step(); f++;
    if (!Number.isFinite(car.pos.y) || !Number.isFinite(car.pos.x)) { fail("car position went NaN"); break; }
    const g = floorUnder(car.pos.x, car.pos.z, car.pos.y);
    worst = Math.max(worst, car.pos.y - g);                                   // how far above its floor (a hop)
    const c = ceilingAt(car.pos.x, car.pos.z, car.pos.y);
    if (car.pos.y + 1.3 > c) lowest = Math.max(lowest, car.pos.y + 1.3 - c);   // roof of the car into the slab above
    if (watch) watch();
  }
  keys.f = keys.b = keys.l = keys.r = false;
  return { done: i >= route.length, hits, hop: worst, intoCeiling: lowest, sec: f / 60 };
}
const lvl = (y) => Math.round(y / LV);

/* ---- 1. in, up to the roof, down and out ---- */
place(-11.2, 22, 0, Math.PI);
const upRoute = [[-11.2, 12], [-11.2, 0], [-11.2, -10], [-8, -11.5], [0, -11.5], [11.2, -11.5], [11.2, -9], [11.2, 0], [11.2, 10], [8, 11.5], [0, 11.5], [-11.2, 11.5], [-11.2, 9], [-11.2, 0], [-11.2, -10], [-6, -11], [0, -4], [0, 0]];
const want = [0, null, 1, 1, 1, 1, 1, null, 2, 2, 2, 2, 2, null, 3, 3, 3, 3];
const up = drive(upRoute);
if (!up.done) fail(`drove into the garage but didn't reach the roof (got to ${up.hits.length} of ${upRoute.length} points)`);
up.hits.forEach((y, k) => { if (want[k] != null && Math.abs(y - want[k] * LV) > 0.06) fail(`up: point ${k} should be on level ${want[k]}, car at y ${y.toFixed(2)}`); });
console.log(`up: ${up.done ? "reached the roof" : "stuck"} in ${up.sec.toFixed(0)} s, highest hop ${up.hop.toFixed(2)} m, into the slab above ${up.intoCeiling.toFixed(2)} m`);
if (up.hop > 0.35) fail(`car left the floor by ${up.hop.toFixed(2)} m on the way up`);
if (up.intoCeiling > 0.05) fail(`car roof went ${up.intoCeiling.toFixed(2)} m into the floor above`);
// camera on the roof: open sky, normal height
place(4, -11.3, TOP, -Math.PI / 2);          // from the roof's back row, heading west
const downRoute = [[-6, -11.3], [-11.2, -10], [-11.2, -6], [-11.2, 6], [-11.2, 10], [-8, 11.5], [0, 11.5], [8, 11.5], [11.2, 9.5], [11.2, 0], [11.2, -9.5], [8, -11.5], [0, -11.5], [-8, -11.5], [-11.2, -9.5], [-11.2, 0], [-11.2, 10], [-8, 12.3], [0, 12.3], [8, 12.3], [11.2, 15], [11.2, 22]];
const dwant = [3, 3, null, null, 2, 2, 2, 2, 2, null, 1, 1, 1, 1, 1, null, 0, 0, 0, 0, 0, 0];
const dn = drive(downRoute);
if (!dn.done) fail(`drove down from the roof but didn't get out of the exit (got to ${dn.hits.length} of ${downRoute.length} points)`);
dn.hits.forEach((y, k) => { if (dwant[k] != null && Math.abs(y - dwant[k] * LV) > 0.06) fail(`down: point ${k} should be on level ${dwant[k]}, car at y ${y.toFixed(2)}`); });
console.log(`down: ${dn.done ? "out of the exit" : "stuck"} in ${dn.sec.toFixed(0)} s, highest hop ${dn.hop.toFixed(2)} m, into the slab above ${dn.intoCeiling.toFixed(2)} m`);
if (dn.hop > 0.5) fail(`car left the floor by ${dn.hop.toFixed(2)} m on the way down`);
if (dn.intoCeiling > 0.05) fail(`car roof went ${dn.intoCeiling.toFixed(2)} m into the floor above on the way down`);

/* ---- 2. the ground-floor exit lane under the east ramp ---- */
place(11.2, 22, 0, Math.PI);
let maxY = 0;
const lane = drive([[11.2, 10], [11.2, 0], [11.2, -11], [8, -12.5], [4, -12.5], [0, -9], [0, 9], [6, 12], [11.2, 13], [11.2, 22]], 7, 60, () => { maxY = Math.max(maxY, car.pos.y); });
if (!lane.done) fail("couldn't drive the ground-floor exit lane under the east ramp and back out");
if (maxY > 0.05) fail(`driving on the ground floor lifted the car to y ${maxY.toFixed(2)} (it stepped onto a ramp or deck)`);
console.log(`ground floor: ${lane.done ? "drove the whole loop" : "stuck"}, highest y ${maxY.toFixed(2)}`);

/* ---- 3. rails hold ---- */
function ram(x, z, y, head, sec = 3) {
  place(x, z, y, head);
  car.vel.set(Math.sin(head) * 12, 0, Math.cos(head) * 12);
  let minY = y, maxY2 = y;
  for (let k = 0; k < sec * 60; k++) { calm(); keys.f = true; step(); minY = Math.min(minY, car.pos.y); maxY2 = Math.max(maxY2, car.pos.y); }
  keys.f = false;
  return { minY, maxY: maxY2, z: car.pos.z - cz, x: car.pos.x - cx };
}
for (const [what, x, z, y, head, zEdge] of [
  ["level 1 front, west", -11.2, 12.5, LV, Math.PI, 8], ["level 1 front, east", 11.2, 12.5, LV, Math.PI, 8],
  ["level 2 back, east", 11.2, -12.5, 2 * LV, 0, -8], ["level 2 back, west", -11.2, -12.5, 2 * LV, 0, -8],
  ["roof front, west", -11.2, 12.5, TOP, Math.PI, 8]]) {
  const r = ram(x, z, y, head);
  const past = head === 0 ? r.z > zEdge : r.z < zEdge;
  if (r.minY < y - 0.05 || past) fail(`${what}: the rail didn't hold (car ended at z ${r.z.toFixed(1)}, lowest y ${r.minY.toFixed(2)})`);
}
{ const r = ram(-11.2, -12.5, 0, 0); if (r.maxY > 0.05 || r.z > -8) fail(`ground floor, west: drove under the first ramp's high end (z ${r.z.toFixed(1)}, y ${r.maxY.toFixed(2)})`); }
for (const [what, x, z, y, head] of [["level 1 side wall", 0, 11.5, LV, Math.PI / 2], ["roof back wall", 0, -11.5, TOP, -Math.PI / 2], ["level 2 middle into the west wall", -3.5, 0, 2 * LV, -Math.PI / 2]]) {
  const r = ram(x, z, y, head, 3);
  if (r.minY < y - 0.05 || Math.abs(r.x) > 14.6 || (what.includes("west wall") && r.x < -8.1)) fail(`${what}: went through (x ${r.x.toFixed(1)}, lowest y ${r.minY.toFixed(2)})`);
}
console.log("rails and walls: checked 9 edges at 43 km/h");

/* ---- 4. a fast run up the first ramp ---- */
place(-11.2, 24, 0, Math.PI);
car.vel.set(0, 0, -20);
let fastIn = 0, fastHop = 0;
for (let k = 0; k < 3 * 60; k++) {
  calm(); keys.f = true; step();
  const c = ceilingAt(car.pos.x, car.pos.z, car.pos.y);
  fastIn = Math.max(fastIn, car.pos.y + 1.3 - c);
  fastHop = Math.max(fastHop, car.pos.y - floorUnder(car.pos.x, car.pos.z, car.pos.y));
}
keys.f = false;
if (fastIn > 0.05) fail(`a 72 km/h run up the first ramp put the car ${fastIn.toFixed(2)} m into the floor above`);
if (lvl(car.pos.y) !== 1 || Math.abs(car.pos.y - LV) > 0.05) fail(`after a fast run up the first ramp the car is at y ${car.pos.y.toFixed(2)}, not on level 1`);
console.log(`fast run: ended on level ${lvl(car.pos.y)}, highest hop ${fastHop.toFixed(2)} m`);

/* ---- 5. floors under you, and walking up ---- */
let holes = 0;
const W0 = 7.95, W1 = 8.25;
for (let L1 = 1; L1 <= 3; L1++) for (let x = -13.5; x <= 13.5; x += 1) for (let z = -13.5; z <= 13.5; z += 1) {
  const ax = Math.abs(x);
  if (ax > W0 - 0.05 && ax < W1 + 0.05) continue;                          // the shear wall
  if (ax > W1 && Math.abs(z) < 8 && (x < 0 || L1 < 3)) continue;            // a ramp runs here
  const [X, Z] = W(x, z);
  if (Math.abs(deckAt(X, Z, L1 * LV + 0.2) - L1 * LV) > 0.01) holes++;
}
if (holes) fail(`${holes} points on the garage floors have no floor under them`);
P.session.mode = "foot";
// park the car outside first: the drives above leave it somewhere on level 1 (where depends on the run), and
// parked at the top of the first ramp it blocks the walk below (that was the chance failure on CI)
{ const [X, Z] = W(0, 24); place(0, 24, landHeightAt(X, Z), 0); }
const pl = P.player;
C18.set_camDist(3);
// walk until past the top of the ramp (or give up after `sec`): walking speed and how fast you get going are
// tuned by the player lanes, so this doesn't depend on a fixed time
const walk = (x, z, y, head, sec, done) => { const [X, Z] = W(x, z); pl.pos.set(X, y, Z); pl.vel.set(0, 0, 0); pl.air = null; C18.set_camYaw(head); for (let k = 0; k < sec * 60; k++) { calm(); keys.f = true; C18.set_camYaw(head); step(); if (done && done()) break; } keys.f = false; for (let k = 0; k < 60; k++) { calm(); step(); } };
walk(-11.2, 11, 0, Math.PI, 14, () => pl.pos.z - cz < -9.5);
const pz = pl.pos.z - cz;
if (pz > -8.5 || Math.abs(pl.pos.y - LV) > 0.05) fail(`walking up the first ramp: ended at z ${pz.toFixed(1)}, y ${pl.pos.y.toFixed(2)} (expected level 1 past the top)`);
console.log(`on foot: walked up the first ramp to y ${pl.pos.y.toFixed(2)}`);
C18.set_camDist(0);

/* ---- 6. camera under the ceiling ---- */
for (const L1 of [1, 2]) {
  P.session.mode = "foot";
  const [X, Z] = W(0, -4); pl.pos.set(X, L1 * LV, Z); pl.vel.set(0, 0, 0); pl.air = null;
  for (let k = 0; k < 120; k++) { calm(); step(); }
  const ceil = ceilingAt(cam.pos.x, cam.pos.z, L1 * LV);
  if (!(cam.pos.y < ceil - 0.2) || cam.pos.y < L1 * LV) fail(`level ${L1} on foot: camera at y ${cam.pos.y.toFixed(2)}, ceiling ${ceil.toFixed(2)}`);
  V.set_car(car); P.session.mode = "drive"; place(0, -4, L1 * LV, 0);
  for (let k = 0; k < 120; k++) { calm(); step(); }
  const c2 = ceilingAt(cam.pos.x, cam.pos.z, L1 * LV);
  if (!(cam.pos.y < c2 - 0.2) || cam.pos.y < L1 * LV) fail(`level ${L1} in a car: camera at y ${cam.pos.y.toFixed(2)}, ceiling ${c2.toFixed(2)}`);
  console.log(`camera on level ${L1}: on foot and in a car, under the ceiling`);
}
console.log(bad ? `garage: ${bad} problem(s)` : "garage: all good");
process.exit(bad ? 1 : 0);
