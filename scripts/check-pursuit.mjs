// Police pursuit (headless, real game code):
//  1. The evade bug: getting a star far from any station and standing still must NOT clear it before police
//     have found you. Units have to arrive (from the nearest station) and stay on you for a while first.
//  2. Losing them still works once they've found you: hide out of sight long enough and the stars clear.
//  3. Police helicopters: one lifts off at 3 stars and circles you, its door gunner hits you at 4 stars,
//     a second one joins at 5 stars, both stay clear of the rooftops.
//  4. You can shoot them down: rifle fire wears one down, it falls, explodes where it lands and burns out;
//     a rocket kills one outright; a new one comes back later.
//  5. A fast car can outrun one (it tops out at 30 m/s). With the cheat on, stars still never clear.
// Exit code 1 on any failure.   npm run check:chase
import { bootGame } from "./headless.mjs";
import * as THREE from "three";

const m = await bootGame();
const S = m["35"], W = m["11"], P = m["05"], L = m["14"], C = m["18"], V = m["04"], H = m["13"], B = m["01"], D = m["10"];
let t = 0, bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const pl = C.pl, player = P.player;
// the old map's grid street i (0-13) as a place; the redeveloped map (stage 27): the same spread over its bounds,
// on the nearest road (roadAt) or anywhere (gx, gz, for a spot that moves)
const NEWM = (await import("../src/game/map-mode.js")).NEWMAP;
const RN = await import("../src/game/road-net.js"), BND = (await import("../src/game/world-plan.js")).BOUNDS;
const gx = (i) => (NEWM ? BND.x0 + 60 + (i / 13) * (BND.x1 - BND.x0 - 120) : B.roadPos[i]);
const gz = (i) => (NEWM ? BND.z0 + 60 + (i / 13) * (BND.z1 - BND.z0 - 120) : B.roadPos[i]);
const { landHeightAt } = await import("../src/game/02-city-build.js");
const yAt = (x, z) => (NEWM ? landHeightAt(x, z, 50) : 0);
const roadAt = (i, j) => { if (!NEWM) return [B.roadPos[i], B.roadPos[j]]; const q = RN.nearestRoad(gx(i), gz(j), 400); return [q.x, q.z]; };
const step = () => { t += 1 / 60; S.step(1 / 60, t); };
for (let i = 0; i < 30; i++) step();
const cars = () => V.vehicles.filter((v) => v.kind === "police" && v !== V.car && !v.wreck);
const live = () => H.helis.filter((h) => h.on && !h.dead && !h.leaving);
function reset() {
  for (let i = 0; i < 60 * 5 && (L.overlayT || 0) > 0; i++) step();
  C.set_god(false);
  L.respawnPlayer(); L.clearPolice();
  for (let i = 0; i < 30; i++) step();
  P.session.mode = "foot"; pl.down = 0; pl.tumble = null;
}

// 1 + 2: far corners of the city, standing still
for (const [bi, bj] of [[0, 0], [0, 13], [13, 13], [12, 1]]) {
  reset();
  const [x, z] = roadAt(bi, bj);
  const y = yAt(x, z), hold = () => { player.pos.set(x, y, z); player.vel.set(0, 0, 0); };
  hold(); W.addStars(1);
  const t0 = t;
  let seenT = -1, clearT = -1, fate = "";
  for (let i = 0; i < 60 * 90; i++) {
    const o0 = L.overlayT || 0;
    hold(); step(); pl.hp = 100;
    if (seenT < 0 && W.law.seen) seenT = t - t0;
    if ((L.overlayT || 0) > o0 + 1) { clearT = t - t0; fate = L.lastFate; break; }   // busted (or wasted) by the officers
    if (W.law.stars === 0) { clearT = t - t0; fate = "evaded"; break; }
  }
  console.log(`1 star at ${bi},${bj}, standing still: police found you after ${seenT.toFixed(1)} s, stars cleared after ${clearT.toFixed(1)} s (${fate || "still wanted"})`);
  if (seenT < 0) fail(`police never reached you at ${bi},${bj}`);
  else if (seenT > 45) fail(`police took ${seenT.toFixed(0)} s to reach you at ${bi},${bj}`);
  if (fate === "evaded" && (seenT < 0 || clearT < seenT + W.PURSUIT.chaseMin(1))) fail(`stars cleared ("evaded") at ${bi},${bj} before police chased you`);
}
// 2: once they've found you, getting away still works. Police are pulled off you after contact (as if you lost them).
{
  reset();
  { const [x, z] = roadAt(7, 3); player.pos.set(x, yAt(x, z), z); }
  W.addStars(2);
  let found = -1;
  for (let i = 0; i < 60 * 60 && found < 0; i++) { player.vel.set(0, 0, 0); step(); pl.hp = 100; if (W.law.seen) found = t; }
  for (let i = 0; i < 60 * 60 && W.law.stars > 0; i++) { step(); pl.hp = 100; L.clearPolice(); }
  const took = t - found;
  console.log(`2 stars, lost the police right after they found you: stars cleared after ${took.toFixed(1)} s`);
  if (found < 0) fail("police never found you for the escape test");
  else if (W.law.stars !== 0) fail("stars never cleared after losing the police");
  else if (took < W.PURSUIT.chaseMin(2)) fail(`stars cleared ${took.toFixed(1)} s after contact (should take at least ${W.PURSUIT.chaseMin(2)} s)`);
  else if (took > 60) fail(`stars took ${took.toFixed(0)} s to clear after losing the police`);
}

// 3: helicopters by star level. Cheat keeps the stars on; officers on foot removed so the test isn't a bust.
reset();
const spot = new THREE.Vector3(...((p) => [p[0], yAt(p[0], p[1]), p[1]])(roadAt(5, 5)));
const hold = () => { player.pos.copy(spot); player.vel.set(0, 0, 0); P.session.mode = "foot"; };
const keepStars = (n) => { W.law.stars = n; W.law.heat = W.STAR_HEAT[n]; W.law.lastSeen = t; };
// ground police removed so this tests the helicopters alone (and a ram or a bust can't end the test early)
const T = m["07"];
// a traffic car stopped right beside you soaks up shots meant for you; clear those so the test measures the gunner
const noCover = () => { for (const tr of T.traffic) if (tr.mode !== "off" && Math.hypot(tr.pos.x - spot.x, tr.pos.z - spot.z) < 10) tr.mode = "off"; };
const noFootCops = () => { for (const p of m["08"].peds) if (p.cop) { p.cop = false; p.state = "init"; } for (const v of cars()) V.disposeVehicle(v); pl.armor = 100; };
hold(); W.addStars(2);
let launched2 = false;
for (let i = 0; i < 60 * 15; i++) { hold(); step(); keepStars(2); pl.hp = 100; if (live().length) launched2 = true; }
if (launched2) fail("a helicopter came at 2 stars");
let launchT = -1, minAlt = 1e9, maxR = 0, hpLost = 0, seenF = 0, airF = 0;
const tS = t;
for (let i = 0; i < 60 * 40; i++) {
  hold(); const hp0 = pl.hp; step(); keepStars(3); noFootCops();
  if (pl.hp < hp0) hpLost += hp0 - pl.hp;
  pl.hp = 100; pl.armor = 0;
  const h = live()[0];
  if (h && launchT < 0) launchT = t - tS;
  if (h && t - tS > launchT + 15) {
    airF++; if (W.law.seen) seenF++;
    let top = 0; for (const c of B.nearColliders(h.pos.x, h.pos.z, 3)) if (h.pos.x > c.x0 && h.pos.x < c.x1 && h.pos.z > c.z0 && h.pos.z < c.z1) top = Math.max(top, c.h);
    minAlt = Math.min(minAlt, h.pos.y - top);
    maxR = Math.max(maxR, Math.hypot(h.pos.x - spot.x, h.pos.z - spot.z));
  }
}
console.log(`3 stars: helicopter launched after ${launchT.toFixed(1)} s, lowest clearance over a roof ${minAlt.toFixed(1)} m, widest circle ${maxR.toFixed(1)} m, ${live().length} in the air`);
if (launchT < 0) fail("no helicopter at 3 stars");
if (live().length !== 1) fail(`${live().length} helicopters at 3 stars (want 1)`);
if (minAlt < 8) fail(`helicopter came within ${minAlt.toFixed(1)} m of a roof`);
if (maxR > 50) fail(`helicopter strayed ${maxR.toFixed(0)} m from you`);
if (seenF < airF * 0.5) fail(`the helicopter only counted as police seeing you ${(100 * seenF / Math.max(1, airF)).toFixed(0)}% of the time`);
// 4 stars: the door gunner shoots
hpLost = 0;
for (let i = 0; i < 60 * 40; i++) { hold(); const hp0 = pl.hp; step(); keepStars(4); noFootCops(); noCover(); for (const v of cars()) V.disposeVehicle(v); if (pl.hp < hp0) hpLost += hp0 - pl.hp; pl.hp = 100; pl.armor = 0; }
console.log(`4 stars: door gunner took ${hpLost.toFixed(0)} hp off you in 40 s`);
if (hpLost < 5) fail("the helicopter door gunner never hit you at 4 stars");
if (hpLost > 600) fail(`the helicopter door gunner is far too deadly (${hpLost.toFixed(0)} hp in 40 s)`);
// 5 stars: two
for (let i = 0; i < 60 * 30; i++) { hold(); step(); keepStars(5); noFootCops(); pl.hp = 100; }
console.log(`5 stars: ${live().length} helicopters`);
if (live().length !== 2) fail(`${live().length} helicopters at 5 stars (want 2)`);
{
  const [a, b] = live();
  if (a && b && a.pos.distanceTo(b.pos) < 10) fail(`the two helicopters fly ${a.pos.distanceTo(b.pos).toFixed(1)} m apart`);
}

// 4: shoot one down with the rifle (real ray tests and damage)
const rifle = C.WEAPONS[C.WI.rifle];
const o = new THREE.Vector3(), d = new THREE.Vector3();
// shoot the one you can see (a rooftop may hide the other)
let target = null;
for (let i = 0; i < 60 * 20 && !target; i++) {
  for (const h of live()) { o.set(player.pos.x, 1.5, player.pos.z); d.subVectors(h.pos, o).normalize(); if (C.rayHit(o, d, 200, "player", null).obj === h) { target = h; break; } }
  if (!target) { hold(); step(); keepStars(5); noFootCops(); pl.hp = 100; }
}
let shots = 0, hits = 0;
const copkills0 = W.law.heat;
while (target && !target.dead && shots < 400) {
  hold(); step(); keepStars(5); noFootCops(); pl.hp = 100;
  o.set(player.pos.x, 1.5, player.pos.z);
  d.subVectors(target.pos, o).normalize();
  const h = C.rayHit(o, d, 200, "player", null);
  shots++;
  if (h.kind === "pheli") hits++;
  C.applyHit(h, rifle.dmg, d, true);
}
console.log(`rifle: ${hits} hits of ${shots} shots brought it down: ${target && target.dead ? "yes" : "no"}`);
if (!target || !target.dead) fail("rifle fire never brought the helicopter down");
else if (hits < 8) fail(`helicopter went down after only ${hits} rifle hits (too weak)`);
let landedAt = -1, boom = false, hidden = -1;
const tF = t;
for (let i = 0; i < 60 * 25; i++) {
  hold(); step(); keepStars(5); noFootCops(); pl.hp = 100;
  if (target.landed && landedAt < 0) { landedAt = t - tF; boom = true; }
  if (target.on === false && hidden < 0) hidden = t - tF;
}
console.log(`it fell for ${landedAt.toFixed(1)} s, exploded, burned out and cleared after ${hidden.toFixed(1)} s`);
if (landedAt < 0 || landedAt > 12) fail("the downed helicopter never hit the ground");
if (hidden < 0) fail("the wreck never cleared");
// a rocket kills one outright (homing, so the test doesn't depend on aim)
const second = live()[0];
if (second) {
  // up to two rockets, like a player would fire again if a rooftop ate the first
  let fired = 0;
  for (; fired < 2 && !second.dead; fired++) {
    // wait for a clear line from you to it (no rooftop in the way), then fire
    for (let i = 0; i < 60 * 20; i++) {
      o.set(player.pos.x, 1.5, player.pos.z); d.subVectors(second.pos, o).normalize();
      if (C.rayHit(o, d, 200, "player", null).kind === "pheli") break;
      hold(); step(); keepStars(5); noFootCops(); pl.hp = 100;
    }
    o.set(player.pos.x, 1.5, player.pos.z);
    // lead the target like a player would: aim where it will be when the rocket gets there
    const aim = second.pos.clone().addScaledVector(second.vel, second.pos.distanceTo(o) / 90);
    d.subVectors(aim, o).normalize();
    D.fireRocket(o.clone(), d.clone(), null, () => (second.wreck ? null : second.pos), 64, 4);   // a locked-on missile, like the helicopter's
    for (let i = 0; i < 60 * 4 && !second.dead; i++) { hold(); step(); keepStars(5); noFootCops(); pl.hp = 100; }
  }
  console.log(`rocket at the second helicopter: ${second.dead ? `down (${fired} fired)` : "still flying"}`);
  if (!second.dead) fail("a rocket didn't bring the helicopter down");
} else fail("no second helicopter for the rocket test");
// a new one comes back later
let back = false;
for (let i = 0; i < 60 * 50 && !back; i++) { hold(); step(); keepStars(5); noFootCops(); pl.hp = 100; if (live().length) back = true; }
console.log(`replacement helicopter: ${back ? "came" : "never came"}`);
if (!back) fail("no replacement helicopter after they were shot down");

// outrun it: a fast car (45 m/s) gets away from a 3-star helicopter; police on the ground are kept off you
{
  reset();
  const pos = new THREE.Vector3(gx(2), 0, gz(1));
  const run = () => { P.session.mode = "foot"; player.pos.copy(pos); player.vel.set(0, 0, 0); };
  run(); W.addStars(3);
  let up = false;
  for (let i = 0; i < 60 * 40 && !up; i++) { run(); step(); pl.hp = 100; for (const v of cars()) V.disposeVehicle(v); noFootCops(); if (live().length && live()[0].sees) up = true; }
  if (!up) fail("no helicopter found you for the outrun test");
  let cleared = -1; const t0 = t;
  for (let i = 0; i < 60 * 70 && cleared < 0; i++) {
    pos.z = Math.min(gz(13), pos.z + 45 / 60);
    if (pos.z >= gz(13)) pos.x = Math.min(gx(13), pos.x + 45 / 60);
    run(); step(); pl.hp = 100; for (const v of cars()) V.disposeVehicle(v); noFootCops();
    if (W.law.stars === 0) cleared = t - t0;
  }
  console.log(`outran the 3-star helicopter at 45 m/s: stars cleared after ${cleared.toFixed(1)} s`);
  if (cleared < 0) fail("couldn't outrun the helicopter in a fast car");
}

// 5: cheat on, stars stay even with helicopters overhead and police gone
C.set_god(true); keepStars(5);
for (let i = 0; i < 60 * 30; i++) { hold(); step(); pl.hp = 100; L.clearPolice(); }
console.log(`cheat on, 30 s with police cleared: ${W.law.stars} stars`);
if (W.law.stars !== 5) fail(`stars faded with the cheat on (${W.law.stars})`);
C.set_god(false);
// busted/respawn takes the helicopters away
L.respawnPlayer();
step();
if (H.helis.some((h) => h.on)) fail("helicopters stayed after respawn");

console.log(bad ? `${bad} problem(s)` : "pursuit checks passed");
process.exit(bad ? 1 : 0);
