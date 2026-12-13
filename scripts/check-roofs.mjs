// Accessible rooftops (stage 19.2), in the real game code. For every rooftop lift (at least 5):
//  1. at the street call point, E takes you to the roof: you stand on the roof floor, the camera comes with you;
//  2. walking the roof in 8 directions you never walk off it (the rail holds), except off the jump ledge;
//  3. off the jump ledge you fall, can open the parachute and land alive in the street (tall roofs);
//  4. a fast fall onto the roof lands on its floor, not inside the building;
//  5. the lift back down puts you on the street;
// and on every rooftop helipad a helicopter set down on it rests on the pad.
// Exit code 1 on any failure.   npm run check:roofs
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], P = m["05"], S = m["35"], I = m["06"], C18 = m["18"];
const { LIFTS, LEDGES, PADS, nearLift, useLift } = await import("../src/game/lifts.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
let bad = 0;
const fail = (msg) => { bad++; if (bad < 40) console.log("FAIL " + msg); };
let t = 0;
const step = () => { t += 1 / 60; S.step(1 / 60, t); };
const calm = () => { const W = m["11"].law; W.stars = 0; W.heat = 0; W.reports.length = 0; C18.pl.hp = 100; };
const keys = I.keys, cam = I.camState, pl = P.player, ses = P.session;
for (let k = 0; k < 30; k++) step();
ses.mode = "foot";
const stand = (p) => { pl.pos.set(p.x, p.y, p.z); pl.vel.set(0, 0, 0); pl.air = null; pl.down = 0; pl.heading = p.h; };
const settle = (n = 30) => { for (let k = 0; k < n; k++) { calm(); step(); } };
const rel = (x) => x.toFixed(2);

const ups = LIFTS.filter((l) => l.to.y > l.y);
if (ups.length < 5) fail(`only ${ups.length} rooftop lifts (want 5: garage, hotel terrace, two helipad towers, a rooftop with units)`);
for (const want of ["garage", "hotel", "helipad tower", "mech tower"]) if (!ups.some((l) => l.name === want)) fail(`no "${want}" roof (did that block's building change?)`);
if (ups.filter((l) => l.name === "helipad tower").length < 2) fail("fewer than 2 helipad towers");

for (const st of ups) {
  const roof = st.to, Y = roof.y, tag = `${st.name} (${Y.toFixed(0)} m)`;
  /* 1. up */
  stand(st); settle(20);
  const l = nearLift(pl, ses);
  if (l !== st) { fail(`${tag}: standing at the street call point, no lift offered`); continue; }
  useLift(l, pl, cam);
  const camGap = cam.pos.distanceTo(pl.pos);
  settle(90);
  if (Math.abs(pl.pos.y - Y) > 0.05 || pl.air) fail(`${tag}: after the lift up you're at y ${rel(pl.pos.y)} (${pl.air ? "falling" : "standing"}), roof is ${rel(Y)}`);
  if (camGap > 20) fail(`${tag}: the camera was left ${camGap.toFixed(0)} m behind after the lift`);
  if (nearLift(pl, ses) !== roof) fail(`${tag}: on arrival the lift down isn't offered`);
  /* 2. walk the roof */
  C18.set_camDist(3);
  let fell = 0, held = 0;
  for (let d = 0; d < 8; d++) {
    stand(roof); settle(5);
    const yaw = (d / 8) * Math.PI * 2;
    let lowest = Y, offAt = null;
    for (let k = 0; k < 5 * 60; k++) {
      calm(); keys.f = true; C18.set_camYaw(yaw); step();
      if (pl.air && !offAt) offAt = pl.pos.clone();
      if (!pl.air) lowest = Math.min(lowest, pl.pos.y);
      if (pl.air && pl.pos.y < Y - 3) break;
    }
    keys.f = false;
    if (offAt) {
      const ok = LEDGES.some((e) => offAt.x > e.x0 - 0.8 && offAt.x < e.x1 + 0.8 && offAt.z > e.z0 - 0.8 && offAt.z < e.z1 + 0.8 && Math.abs(e.y - Y) < 0.1);
      if (!ok) fail(`${tag}: walking (direction ${d}) you went off the roof at ${rel(offAt.x)}, ${rel(offAt.z)}, not at the jump ledge`);
      else fell++;
    } else held++;
    if (lowest < Y - 0.05) fail(`${tag}: walking (direction ${d}) you sank to y ${rel(lowest)}`);
  }
  /* 3. the jump ledge (tall roofs) */
  const ledge = LEDGES.find((e) => Math.abs(e.y - Y) < 0.1 && Math.hypot((e.x0 + e.x1) / 2 - roof.x, (e.z0 + e.z1) / 2 - roof.z) < 40);
  if (Y > 30 && !ledge) fail(`${tag}: no jump ledge`);
  if (ledge) {
    const cx = (ledge.x0 + ledge.x1) / 2 - ledge.ox * 1.6, cz = (ledge.z0 + ledge.z1) / 2 - ledge.oz * 1.6;
    stand({ x: cx, y: Y, z: cz, h: Math.atan2(ledge.ox, ledge.oz) }); settle(5);
    const yaw = Math.atan2(ledge.ox, ledge.oz);
    let off = false, chute = false, landed = null, k = 0;
    for (; k < 70 * 60; k++) {
      calm();
      keys.f = !off; C18.set_camYaw(yaw);
      keys.hb = off && pl.air && !pl.air.chute && Y - pl.pos.y > 12 && k % 2 === 0;
      step();
      if (pl.air) off = true;
      if (pl.air && pl.air.chute) chute = true;
      if (off && !pl.air) { landed = pl.pos.y; break; }
    }
    keys.f = keys.hb = false;
    if (!off) fail(`${tag}: walking off the jump ledge, you didn't fall`);
    else if (Y > 30 && !chute) fail(`${tag}: jumping off, the parachute wouldn't open`);
    else if (landed == null) fail(`${tag}: jumped off and never landed in 70 s`);
    else if (landed > Y - 10) fail(`${tag}: jumped off and landed at y ${rel(landed)} (still on the building?)`);
    else console.log(`${tag}: walked the roof (${held} ways held${fell ? `, ${fell} off the ledge` : ""}), jumped off the ledge${chute ? " with the parachute" : ""}, landed at y ${rel(landed)} after ${(k / 60).toFixed(0)} s`);
  } else console.log(`${tag}: walked the roof, the edge held every way (${held})`);
  C18.set_camDist(0);
  /* 4. a fast fall onto the roof */
  stand({ x: roof.x, y: Y + 60, z: roof.z, h: 0 });
  pl.air = { vx: 0, vz: 0, vy: -55, chute: false, t: 1, hbPrev: true, openT: 0, noChute: true };
  let hitY = null;
  for (let k = 0; k < 4 * 60 && hitY == null; k++) { calm(); step(); if (!pl.air) hitY = pl.pos.y; }
  if (hitY == null || Math.abs(hitY - Y) > 0.05) fail(`${tag}: falling fast onto the roof you stopped at y ${hitY == null ? "nowhere" : rel(hitY)}, roof is ${rel(Y)}`);
  for (let k = 0; k < 20 * 60 && m["14"].overlayT > 0; k++) { calm(); step(); }   // a fall like that is fatal: wait out the respawn
  settle(10); ses.mode = "foot";
  /* 5. down */
  stand(roof); settle(10);
  const d = nearLift(pl, ses);
  if (d !== roof) { fail(`${tag}: on the roof by the booth, no lift down offered`); continue; }
  useLift(d, pl, cam); settle(60);
  const g = landHeightAt(pl.pos.x, pl.pos.z, pl.pos.y);
  if (pl.air || Math.abs(pl.pos.y - g) > 0.05 || pl.pos.y > 1) fail(`${tag}: after the lift down you're at y ${rel(pl.pos.y)}`);
}

/* helicopters on the rooftop pads */
const heli = V.vehicles.find((v) => v.isHeli);
if (!heli) fail("no helicopter to test the pads with");
else if (PADS.length < 2) fail(`only ${PADS.length} rooftop helipads`);
else for (const p of PADS) {
  V.set_car(heli); ses.mode = "drive";
  heli.pos.set(p.x, p.y + 4, p.z); heli.vel.set(0, 0, 0); heli.vy = -4; heli.health = 100; heli.wreck = false; heli.heading = 0;
  let lowest = Infinity;
  for (let k = 0; k < 6 * 60; k++) { calm(); keys.nitro = true; step(); lowest = Math.min(lowest, heli.pos.y); }   // (descend)
  keys.nitro = false;
  if (lowest < p.y - 0.05) fail(`helipad at ${p.y.toFixed(0)} m: the helicopter sank to y ${rel(lowest)}`);
  else if (heli.pos.y > p.y + 0.6) fail(`helipad at ${p.y.toFixed(0)} m: the helicopter didn't set down (y ${rel(heli.pos.y)}, ${rel(heli.pos.x - p.x)}, ${rel(heli.pos.z - p.z)} from the pad's centre)`);
  else console.log(`helipad at ${p.y.toFixed(0)} m: the helicopter set down at y ${rel(heli.pos.y)}`);
  ses.mode = "foot";
}
console.log(bad ? `roofs: ${bad} problem(s)` : `roofs: all good (${ups.length} rooftops, ${PADS.length} helipads)`);
process.exit(bad ? 1 : 0);
