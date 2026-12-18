// Stage 28.1, the connected water world, in the real game code (new map):
//  1. the water: Mirror Lake 3-5.5 m deep in the middle with shallows at the edge; the Westwater Cut channel a
//     continuous waterway from the lake to the open sea, deep enough for boats all the way; the sea deepening offshore;
//  2. the bridges over the channel: cars drive on the deck (it's solid ground at deck height), with water under it and
//     at least BRIDGE.CLEAR of room between the water and the deck's underside for boats;
//  3. swimming: walk in off a shore and you swim (no harm), C dives to near the bed, the oxygen runs out after
//     OXY_TIME s and then health drops, SPACE brings you up, the oxygen fills again, and you walk out on the shore;
//  4. falling in: off the high bridge and from 40 m up you land in the water swimming, unhurt;
//  5. a car driven off the shore into the lake slows to a stop and floods, without wrecking or exploding, and
//     getting out of it in deep water you swim;
//  6. the outer ocean boundary: swimming far out you stop at its edge;
//  7. the look: the water is drawn with its depth (one grid near the city + the deep sea round it), modest in size;
//  8. cost: a swimming frame costs about what a walking frame does.
// Exit code 1 on any failure.   npm run check:water
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const { NEWMAP } = await import("../src/game/map-mode.js");
if (!NEWMAP) { console.log("old map: no water to check"); process.exit(0); }
const P = m["05"], S = m["35"], K = m["06"].keys, V = m["04"];
const WPL = await import("../src/game/world-plan.js"), WLY = await import("../src/game/world-layout.js");
const WA = await import("../src/game/water.js"), SW = await import("../src/game/swim.js");
const { BRIDGES } = await import("../src/game/world-bridges.js");
const { PLAY } = await import("../src/game/01-city-layout.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
const { terrainAt } = await import("../src/game/terrain.js");
let bad = 0, t = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); }, ok = (msg) => console.log("ok   " + msg);
const C = m["18"].pl, pl = P.player, SEA = WPL.SEA_Y;
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; S.step(1 / 60, t); m["11"].law.stars = 0; m["11"].law.heat = 0; } };
const keysOff = () => { for (const q of ["f", "b", "l", "r", "hb", "nitro", "atk", "sprint", "dive"]) K[q] = false; };
const camBehind = (ux, uz) => m["06"].camState.pos.set(pl.pos.x - ux * 6, pl.pos.y + 3, pl.pos.z - uz * 6);
step(30); m["07"].traffic.length = 0; m["08"].peds.length = 0;

// 1. the water
const L = WPL.LAKES[0];
let deep = 0, lcx = 0, lcz = 0;
for (const [x, z] of L.poly) { lcx += x; lcz += z; } lcx /= L.poly.length; lcz /= L.poly.length;
let xs = L.poly.map((p) => p[0]), zs = L.poly.map((p) => p[1]);
for (let x = Math.min(...xs); x <= Math.max(...xs); x += 3) for (let z = Math.min(...zs); z <= Math.max(...zs); z += 3) {
  if (!WLY.inPoly(x, z, L.poly) || (L.island && WLY.inPoly(x, z, L.island))) continue;
  const w = WA.waterAt(x, z); if (w) deep = Math.max(deep, w.depth);
}
let shallowEdge = 0, edgeN = 0;
for (const [x, z] of L.poly) { const dx = lcx - x, dz = lcz - z, d = Math.hypot(dx, dz); const w = WA.waterAt(x + dx / d * 2, z + dz / d * 2); edgeN++; if (!w || w.depth < 1.2) shallowEdge++; }
if (deep < 3 || deep > 5.6) fail(`Mirror Lake's deepest water is ${deep.toFixed(1)} m (want 3-5.5)`); else ok(`Mirror Lake: ${deep.toFixed(1)} m deep at most, shallow at ${shallowEdge}/${edgeN} edge points`);
if (shallowEdge < edgeN * 0.6) fail(`only ${shallowEdge}/${edgeN} points 2 m in from the lake's edge are shallow`);
for (const ch of WPL.CHANNELS) {
  let minD = 1e9, worstAt = null, len = 0;
  for (let k = 0; k < ch.pts.length - 1; k++) {
    const [ax, az] = ch.pts[k], [bx, bz] = ch.pts[k + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
    for (let i = 0; i <= n; i++) {
      const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n, w = WA.waterAt(x, z);
      const d = w ? w.depth : 0; if (d < minD) { minD = d; worstAt = [x, z]; }
      // across: the channel is wide enough for two boats to pass (water 1.5 m deep at +-8 m)
      const tx = -(bz - az), tz = bx - ax, tl = Math.hypot(tx, tz);
      for (const s of [-8, 8]) { const q = WA.waterAt(x + tx / tl * s, z + tz / tl * s); if (!q || q.depth < 1.5) { fail(`${ch.name} is narrow at (${x.toFixed(0)}, ${z.toFixed(0)}): ${q ? q.depth.toFixed(1) : 0} m deep ${s} m off its middle`); } }
    }
    len += Math.hypot(bx - ax, bz - az);
  }
  if (minD < 3.5) fail(`${ch.name}: only ${minD.toFixed(1)} m deep at (${worstAt.map((v) => v.toFixed(0))}) (want 3.5+ all the way)`);
  else ok(`${ch.name}: ${len.toFixed(0)} m of channel, at least ${minD.toFixed(1)} m deep all the way`);
  const [sx, sz] = ch.pts[0], [ex, ez] = ch.pts[ch.pts.length - 1];
  const into = WA.waterAt(sx + 6, sz), sea = WA.waterAt(ex, ez);
  if (!into || !WLY.inPoly(sx + 12, sz, L.poly) && !WA.waterAt(sx + 12, sz)) fail(`${ch.name} doesn't open into the lake`);
  if (!sea || sea.depth < 4) fail(`${ch.name} doesn't reach deep sea at its mouth (${sea ? sea.depth.toFixed(1) : 0} m)`);
  else ok(`${ch.name} runs from the lake to the sea (${sea.depth.toFixed(1)} m deep at its mouth)`);
}
let offshore = 0;
for (const [x, z] of [[0, PLAY.z1 - 20], [PLAY.x1 - 20, 0], [0, PLAY.z0 + 20], [PLAY.x0 + 20, 0]]) { const w = WA.waterAt(x, z); if (!w || w.depth < 5) offshore++; }
if (offshore) fail(`${offshore} of 4 points near the outer boundary aren't deep sea`); else ok("the sea is deep out by the outer boundary on every side");

// 2. bridges
const roadBr = BRIDGES.filter((b) => b.kind === "road");
if (roadBr.length < 1 || roadBr.length > 2) fail(`${roadBr.length} road bridges over the channel (want 1-2)`);
for (const b of BRIDGES) {
  const w = WA.waterAt(b.x, b.z), deck = landHeightAt(b.x, b.z, b.top + 1);
  if (!w) { fail(`no water under ${b.name || b.kind} bridge`); continue; }
  if (Math.abs(deck - b.top) > 0.05) fail(`${b.name || b.kind} bridge: standing on it gives ${deck.toFixed(2)} (deck ${b.top.toFixed(2)})`);
  const room = b.top - WPL.BRIDGE.DECK - w.y, want = b.kind === "road" ? WPL.BRIDGE.CLEAR : WPL.BRIDGE.WALKCLEAR;
  if (room < want - 0.15) fail(`${b.name || b.kind} bridge: ${room.toFixed(1)} m between water and deck (want ${want})`);
  else ok(`${b.name || b.kind} bridge: deck ${b.top.toFixed(1)}, ${room.toFixed(1)} m of room over ${w.depth.toFixed(1)} m of water`);
}

// 3. swimming in off a shore
const [vx, vz] = L.poly[0], ldx = lcx - vx, ldz = lcz - vz, ld = Math.hypot(ldx, ldz), ux = ldx / ld, uz = ldz / ld;
let sx = vx - ux * 14, sz = vz - uz * 14;
P.session.mode = "foot"; pl.air = null; pl.swim = null; pl.down = 0; pl.vel.set(0, 0, 0); C.hp = 100;
pl.pos.set(sx, landHeightAt(sx, sz, 50), sz); pl.heading = Math.atan2(ux, uz);
keysOff(); K.f = true;
let swamAt = -1;
for (let i = 0; i < 60 * 25 && swamAt < 0; i++) { camBehind(ux, uz); step(); if (pl.swim) swamAt = i / 60; }
for (let i = 0; i < 60 * 4; i++) { camBehind(ux, uz); step(); }
K.f = false;
const surfY = pl.pos.y;
if (swamAt < 0) fail("walking into Mirror Lake never started swimming");
else if (C.hp < 100) fail(`walking into the lake cost ${100 - C.hp} health`);
else ok(`walked into Mirror Lake: swimming after ${swamAt.toFixed(1)} s, floating with the feet ${(SEA - surfY).toFixed(2)} m under the surface`);
// dive
const wHere = WA.waterAt(pl.pos.x, pl.pos.z), bed = wHere ? wHere.bed : 0;
K.dive = true; step(60 * 4); K.dive = false;
const hipsY = pl.pos.y + 0.94;
if (!SW.SWIM.under) fail("C didn't take you under the water");
else if (hipsY - bed > 1.4) fail(`diving for 4 s left you ${(hipsY - bed).toFixed(1)} m over the bed (bed ${bed.toFixed(1)})`);
else if (hipsY < bed - 0.05) fail("dived into the lake bed");
else ok(`C dives: down by the bed (${(hipsY - bed).toFixed(2)} m over it), under water`);
// hold at the bottom past the oxygen
const o2a = SW.SWIM.o2;
for (let i = 0; i < 60 * (SW.OXY_TIME + 3); i++) { K.dive = true; step(); }
K.dive = false;
if (SW.SWIM.o2 > 0) fail(`after ${SW.OXY_TIME + 3} s under the oxygen is still ${SW.SWIM.o2.toFixed(2)}`);
else if (C.hp >= 100) fail("out of oxygen and no health lost");
else ok(`oxygen ran out under water (from ${o2a.toFixed(2)}), then health went down to ${C.hp.toFixed(0)}`);
C.hp = 100;
K.hb = true; step(60 * 4); K.hb = false;
if (SW.SWIM.under) fail("SPACE for 4 s didn't bring you back up");
step(60 * 4);
if (SW.SWIM.o2 < 0.999) fail(`4 s at the surface filled the oxygen to only ${SW.SWIM.o2.toFixed(2)}`); else ok("SPACE brings you up; the oxygen fills again at the surface");
// no shooting, punching, jumping or climbing from the water: hold fire and tap SPACE at the surface (pistol in hand)
{
  const CC = m["18"], piW = CC.WI && CC.WI.pistol;
  if (piW != null && C.inv && C.inv.pistol) {
    C.wi = piW; C.reloadT = 0; C.inv.pistol.mag = 5; const mag0 = C.inv.pistol.mag;
    let jumped = false;
    for (let i = 0; i < 60; i++) { if (CC.mouse) CC.mouse.l = true; K.atk = true; K.hb = i % 20 < 3; step(); if (pl.air || pl.climb) jumped = true; }
    if (CC.mouse) CC.mouse.l = false; K.atk = false; K.hb = false;
    if (C.inv.pistol.mag !== mag0) fail(`holding fire while swimming shot ${mag0 - C.inv.pistol.mag} rounds`);
    else if (jumped) fail("SPACE at the surface jumped or climbed out of open water");
    else if (!pl.swim) fail("holding fire at the surface stopped you swimming");
    else ok("no shots, jumps or climbs from the water");
  } else ok("(no pistol in the kit: the no-shooting test is skipped)");
}
// swim back and walk out
K.f = true;
let outAt = -1;
for (let i = 0; i < 60 * 40 && outAt < 0; i++) { camBehind(-ux, -uz); step(); if (!pl.swim && pl.pos.y > SEA) outAt = i / 60; }
K.f = false;
if (outAt < 0) fail(`swimming back to the shore never got you out (at ${pl.pos.x.toFixed(0)}, ${pl.pos.y.toFixed(1)}, ${pl.pos.z.toFixed(0)})`);
else ok(`swam back to the shore and walked out in ${outAt.toFixed(1)} s`);

// 4. falling in
for (const [what, x, z, y] of [["off the high bridge", null, null, null], ["from 40 m up", lcx, lcz, SEA + 40]]) {
  let px = x, pz = z, py = y;
  if (!x) {
    const b = roadBr.reduce((a, c) => (c.top > a.top ? c : a), roadBr[0]);
    let off = 6; while (landHeightAt(b.x + off, b.z, 50) > SEA - 1 && off < 40) off += 1;
    px = b.x + off; pz = b.z; py = b.top + 0.3;
  }
  P.session.mode = "foot"; pl.swim = null; pl.down = 0; pl.tumble = null; pl.vel.set(0, 0, 0); C.hp = 100; keysOff();
  pl.pos.set(px, py, pz); pl.air = { vx: 0, vz: 0, vy: 0, chute: false, t: 0.4, hbPrev: true, openT: 0, noChute: true, jump: true };
  let swam = false;
  for (let i = 0; i < 60 * 8; i++) { step(); if (pl.swim) swam = true; }
  if (!swam) fail(`falling in ${what} didn't end swimming (y ${pl.pos.y.toFixed(1)})`);
  else if (C.hp < 100 || pl.down > 0 || pl.tumble) fail(`falling in ${what} hurt you (health ${C.hp.toFixed(0)}, down ${pl.down > 0}, tumble ${!!pl.tumble})`);
  else ok(`fell in ${what} (${(py - SEA).toFixed(1)} m over the water): swimming, unhurt`);
}

// 5. a car into the lake
{
  P.session.mode = "foot"; pl.swim = null; pl.air = null; keysOff(); SW.stopSwim();
  const car = V.ownCar;
  const x0 = vx - ux * 30, z0 = vz - uz * 30, y0 = landHeightAt(x0, z0, 50), a = Math.atan2(ux, uz);
  car.wreck = false; car.health = 100; car.flooded = false; car.airborne = false; car.vy = 0; car.vel.set(0, 0, 0);
  car.pos.set(x0, y0, z0); car.lastGH = y0; car.heading = a;
  pl.pos.set(x0 - Math.cos(a) * 2.2, y0, z0 + Math.sin(a) * 2.2);
  P.startEnter(car);
  for (let i = 0; i < 60 * 6 && P.session.mode !== "drive"; i++) step();
  if (P.session.mode !== "drive") fail("couldn't get into the test car");
  else {
    car.vel.set(ux * 20, 0, uz * 20); K.f = true;
    let wetT = -1, stopT = -1;
    for (let i = 0; i < 60 * 12; i++) { step(); if (car.flooded && wetT < 0) wetT = i / 60; if (wetT >= 0 && Math.hypot(car.vel.x, car.vel.z) < 1 && stopT < 0) stopT = i / 60; }
    K.f = false;
    if (wetT < 0) fail("the car drove into the lake and never flooded");
    else if (stopT < 0 || stopT - wetT > 4) fail(`the flooded car didn't stop (${Math.hypot(car.vel.x, car.vel.z).toFixed(1)} m/s)`);
    else if (car.wreck || car.health < 60) fail(`the car wrecked itself in the water (health ${car.health.toFixed(0)}, wreck ${car.wreck})`);
    else ok(`a car driven into the lake floods and stops ${(stopT - wetT).toFixed(1)} s later, in one piece (health ${car.health.toFixed(0)})`);
    P.startExit();
    let swam = false;
    for (let i = 0; i < 60 * 6; i++) { step(); if (pl.swim) swam = true; }
    if (!swam) fail(`getting out of the car in ${WA.waterAt(car.pos.x, car.pos.z)?.depth.toFixed(1)} m of water didn't start swimming (mode ${P.session.mode}, y ${pl.pos.y.toFixed(1)})`);
    else ok("getting out of the sunk car you swim");
  }
}

// 6. the outer ocean boundary
{
  P.session.mode = "foot"; pl.air = null; keysOff(); C.hp = 100;
  const x = PLAY.x1 - 30, z = 0;
  pl.swim = null; pl.pos.set(x, SEA - 1.6, z); pl.heading = Math.PI / 2; pl.vel.set(0, 0, 0);
  K.f = true; K.nitro = true;
  for (let i = 0; i < 60 * 25; i++) { m["06"].camState.pos.set(pl.pos.x - 6, pl.pos.y + 3, pl.pos.z); step(); C.hp = 100; }
  keysOff();
  if (!pl.swim) fail("the swimmer by the outer boundary isn't swimming");
  if (pl.pos.x > PLAY.x1 + 0.01) fail(`swam past the outer boundary (${pl.pos.x.toFixed(1)} > ${PLAY.x1})`);
  else ok(`swimming out to sea stops at the outer boundary (${(PLAY.x1 - WPL.BOUNDS.x1).toFixed(0)} m past the city's edge)`);
}

// 7. the look
{
  let near = null, ring = null;
  m["00"].scene.traverse((o) => { if (o.userData && o.userData.groundLayer === "sea") { if (o.geometry.attributes.wDepth && o.geometry.index && o.geometry.index.count > 1000) near = o; else ring = o; } });
  if (!near) fail("no water surface with depth near the city");
  else {
    const tris = near.geometry.index.count / 3;
    if (tris > 60000) fail(`the water near the city is ${tris} triangles (want under 60k)`);
    else ok(`the water is drawn with its depth: ${tris} triangles near the city${ring ? " and the deep sea round it" : ""}`);
    if (!near.material.transparent) fail("the water isn't see-through in the shallows");
  }
}

// 8. cost
{
  const time = (n) => { const a = performance.now(); step(n); return (performance.now() - a) / n; };
  P.session.mode = "foot"; keysOff(); pl.swim = null; pl.air = null;
  pl.pos.set(lcx, SEA - 1.5, lcz); step(30);
  K.f = true; const sw = time(240);
  pl.swim = null; SW.stopSwim(); const gx = vx - ux * 40, gz = vz - uz * 40; pl.pos.set(gx, landHeightAt(gx, gz, 50), gz); step(30);
  const wk = time(240); K.f = false;
  if (sw > wk * 1.6 + 0.6) fail(`a swimming frame costs ${sw.toFixed(2)} ms against ${wk.toFixed(2)} ms walking`);
  else ok(`a swimming frame costs ${sw.toFixed(2)} ms (walking ${wk.toFixed(2)} ms)`);
}
// Reset the flooded test vehicle and swimmer for the crossing.
SW.stopSwim(); pl.air = null; pl.climb = null; pl.down = 0;
V.ownCar.flooded = false; V.ownCar.health = 100; V.ownCar.wreck = false;
// The island bridge is a timber path, separate from the traffic network.
// Start on dry land in each direction and actually drive/walk off the far end.
for (const dir of [-1, 1]) for (const driving of [true, false]) {
  const x = dir < 0 ? -78 : -140, z = dir < 0 ? -60 : -58;
  const h = Math.atan2(dir, -dir * 2 / 56);
  const body = driving ? V.ownCar : pl;
  if (!driving) { V.ownCar.pos.set(-72,0,-60); V.ownCar.vel.set(0,0,0); }
  V.set_car(V.ownCar);
  P.session.mode = driving ? "drive" : "foot";
  body.pos.set(x, 0, z); body.vel.set(0,0,0); body.heading = h;
  body.vy = 0; body.lastGH = 0; body.airborne = false; body.steer = 0;
  keysOff();
  for (let i=0; i<1000 && (body.pos.x - (dir < 0 ? -139 : -81)) * dir < 0; i++) {
    K.f = !driving || body.vel.length() < 6;
    if (!driving) { camBehind(Math.sin(h),Math.cos(h)); m["18"].set_camYaw(h); }
    step();
    if (body.pos.y < -0.12 || body.swim) { fail("fell below island bridge at " + body.pos.x); break; }
  }
  keysOff();
  if ((body.pos.x - (dir < 0 ? -139 : -81)) * dir < 0) fail("island crossing blocked at " + body.pos.toArray());
  else ok((driving ? "drove" : "walked") + (dir < 0 ? " to Mirror Island" : " from Mirror Island"));
}
V.ownCar.pos.set(-72,0,-60); V.ownCar.vel.set(0,0,0);

console.log(bad ? `${bad} water check(s) failed` : "water: all good");
process.exit(bad ? 1 : 0);
