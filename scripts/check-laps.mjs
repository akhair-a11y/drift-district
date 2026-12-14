// Cars never stop dead on an open road (fix Dec 14, 2026: "edge of the map the road, sometimes the car just stops
// or blocks ... even sometimes around the map"), headless, real game code. Traffic and people are cleared away,
// then a car drives the full length of every road, both ways, in the travel lanes, including the whole width of
// the outer ring right up to the edge barrier:
//  1. it never drops under 3 m/s for more than half a second (each stop is printed with its position and the
//     nearest colliders, so a new invisible blocker is easy to find);
//  2. leaning on the edge barrier keeps the speed, and even steering hard into it never stops the car (the old
//     edge clamp sat on the outer lane and cut 20% of the speed every frame);
//  3. hitting the edge barrier head-on bounces the car back off it, and it can drive away;
//  4. the car body stays inside the drawn barrier;
//  5. stopped beside the barrier (touching it, or a little off it, nose a touch toward it or away), full throttle
//     pulls the car away along it on all four sides (Dec 14 report: "still gets stuck edge of map", 0 km/h in the
//     outer lane next to the barrier; the old edge clamp held it at about 4 km/h).
// Exit code 1 on any failure.   npm run check:laps
import { bootGame } from "./headless.mjs";
import { NEWMAP } from "../src/game/map-mode.js";
// The redeveloped map (stage 27) has no outer ring or edge barrier: its roads are driven end to end by check:roads
// (check-world-roads.mjs), and getting stuck at the edge (the shore) is check:edge's new-map part, run here too.
if (NEWMAP) await import("./check-edge.mjs");   // exits with its own code

const m = await bootGame();
const V = m["04"], P = m["05"], S = m["35"], I = m["06"], L = m["01"], T = m["07"], N8 = m["08"];
const { EDGE_IN } = await import("../src/game/34-vehicle-physics.js");
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
let t = 0;
const DT = 1 / 30;
const step = () => { t += DT; S.step(DT, t); };
for (let k = 0; k < 20; k++) step();
const car = V.ownCar; V.set_car(car); P.session.mode = "drive";
const keys = I.keys;
const calm = () => {
  const W = m["11"].law; W.stars = 0; W.heat = 0; W.reports.length = 0; m["18"].pl.hp = 100;
  for (const q of T.traffic) q.mode = "off";
  if (N8.peds) for (const p of N8.peds) p.pos.x = 5000;
  car.health = 100; car.wreck = false;
};
const H = L.HALF, face = H - EDGE_IN;
const outer = (r) => Math.abs(Math.abs(r) - (H - 6)) < 0.5;
const fwdSpeed = () => car.vel.x * Math.sin(car.heading) + car.vel.z * Math.cos(car.heading);
function place(x, z, head) {
  car.pos.set(x, 0, z); car.vel.set(0, 0, 0); car.vy = 0; car.heading = head; car.lastGH = 0; car.steer = 0;
  car.airborne = false; car.gTP = car.gTR = 0;
}
// drive along one road at a fixed lateral offset; returns the stops
// from / to: the stretch of the line to drive (stage 27 sections drop some grid roads: those stretches are skipped)
function lap(axisX, r, dir, lat, speed = 20, from = -(H - 8), to = H - 8) {
  const head = axisX ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (dir > 0 ? 0 : Math.PI);
  const s0 = dir > 0 ? from : to, sEnd = dir > 0 ? to : -from;
  if (axisX) place(s0, r + lat, head); else place(r + lat, s0, head);
  const stops = [];
  let slowT = 0, f = 0, logged = false, maxOut = 0;
  while (f++ < 1600) {
    calm();
    const along = axisX ? car.pos.x : car.pos.z;
    if (dir * along > sEnd) break;
    const vf = fwdSpeed();
    const ta = along + dir * 14, tx = axisX ? ta : r + lat, tz = axisX ? r + lat : ta;
    let want = Math.atan2(tx - car.pos.x, tz - car.pos.z) - car.heading; want = Math.atan2(Math.sin(want), Math.cos(want));
    keys.f = vf < speed; keys.b = false; keys.l = want > 0.02; keys.r = want < -0.02;
    step();
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    const ex = Math.abs(car.pos.x) + Math.abs(fx) * car.halfL + Math.abs(fz) * car.halfW;
    const ez = Math.abs(car.pos.z) + Math.abs(fz) * car.halfL + Math.abs(fx) * car.halfW;
    maxOut = Math.max(maxOut, ex - face, ez - face);
    if (f > 60 && vf < 3) {
      slowT += DT;
      if (slowT > 0.5 && !logged) {
        logged = true;
        const cs = L.nearColliders(car.pos.x, car.pos.z, 4).map((c) => `[${c.x0.toFixed(1)},${c.z0.toFixed(1)}..${c.x1.toFixed(1)},${c.z1.toFixed(1)} h${(+c.h).toFixed(2)}]`).slice(0, 4);
        const vs = V.vehicles.filter((v) => v !== car && Math.hypot(v.pos.x - car.pos.x, v.pos.z - car.pos.z) < 6).map((v) => `car at (${v.pos.x.toFixed(1)}, ${v.pos.z.toFixed(1)})`);
        stops.push(`(${car.pos.x.toFixed(1)}, ${car.pos.z.toFixed(1)}) ${cs.join(" ")} ${vs.join(" ")}`.trim());
      }
    } else slowT = 0;
  }
  keys.f = keys.l = keys.r = false;
  return { stops, maxOut };
}
// 1 + 4: every road, both directions, both travel lanes (the curb lane holds the parked cars); the outer ring
// all the way across, out to the barrier
let runs = 0, allStops = 0, worstOut = -9;
// the open stretches of a grid line: runs of grid roads still there (road-net.js gridOpen)
function stretches(ax, k) {
  const out = [];
  let a = null;
  for (let q = 0; q < L.N; q++) {
    const open = ax ? RN.gridOpen(q, k, q + 1, k) : RN.gridOpen(k, q, k, q + 1);
    if (open && a === null) a = q;
    if (!open && a !== null) { out.push([a, q]); a = null; }
  }
  if (a !== null) out.push([a, L.N]);
  // end 8 m short of the map edge, or 10 m short of a junction where the road stops
  return out.map(([a, b]) => [a === 0 ? -(H - 8) : L.roadPos[a] + 10, b === L.N ? H - 8 : L.roadPos[b] - 10]);
}
const RN = await import("../src/game/road-net.js");
let skipped = 0;
for (const [k, r] of L.roadPos.entries()) for (const ax of [true, false]) for (const d of [1, -1]) for (const [from, to] of stretches(ax, k)) {
  if (from > -(H - 8) || to < H - 8) skipped++;
  const lanes = outer(r) ? [-4.5, -1.5, 1.5, 4.5].map((l) => l * Math.sign(r)).concat([Math.sign(r) * (face - 0.9 - Math.abs(r))]) : [1.5 * -d * (ax ? -1 : 1), 3 * -d * (ax ? -1 : 1)];
  for (const lat of lanes) {
    const { stops, maxOut } = lap(ax, r, d, lat, 20, from, to);
    runs++; worstOut = Math.max(worstOut, maxOut);
    for (const s of stops) { allStops++; fail(`${ax ? "east-west" : "north-south"} road at ${r.toFixed(0)}, heading ${d > 0 ? "+" : "-"}, lane ${lat.toFixed(1)}: stopped at ${s}`); }
  }
}
console.log(`laps: ${runs} runs over ${L.roadPos.length * 2} grid lines (${skipped} cut short where a map section replaced the grid), ${allStops} stops`);
if (worstOut > 0.05) fail(`a car body went ${worstOut.toFixed(2)} m through the drawn edge barrier`);
// 2: scrape along the barrier: leaning on it keeps the speed; steering hard into it grinds slower but never stops
function scrape(aim) {
  place(-H + 60, H - 6, Math.PI / 2);
  let sum = 0, n = 0, f = 0, low = 99;
  while (f++ < 500 && car.pos.x < H - 60) {
    calm();
    const vf = fwdSpeed();
    let want = Math.atan2(14, (face + aim) - car.pos.z) - car.heading; want = Math.atan2(Math.sin(want), Math.cos(want));
    keys.f = vf < 22; keys.l = want > 0.02; keys.r = want < -0.02;
    step();
    if (f > 120) { const sp = car.vel.length(); sum += sp; n++; low = Math.min(low, sp); }
  }
  keys.f = keys.l = keys.r = false;
  return { avg: sum / Math.max(1, n), low };
}
{
  const a = scrape(0.6), b = scrape(3);
  console.log(`edge barrier: leaning on it ${a.avg.toFixed(1)} m/s, steering hard into it ${b.avg.toFixed(1)} m/s (lowest ${b.low.toFixed(1)})`);
  if (a.avg < 16) fail(`leaning on the edge barrier slows the car to ${a.avg.toFixed(1)} m/s (wants 16+)`);
  if (b.low < 3) fail(`steering hard into the edge barrier stops the car (${b.low.toFixed(1)} m/s)`);
}
// 3: head-on into the barrier at 18 m/s: bounces back, then drives away
{
  place(0, H - 30, 0);
  let f = 0, hit = false, back = false;
  while (f++ < 300) {
    calm();
    keys.f = !hit && fwdSpeed() < 18; keys.b = false;
    step();
    if (!hit && car.pos.z > face - car.halfL - 0.05) hit = true;
    if (hit && fwdSpeed() < -1) back = true;
    if (hit && f > 30 && (back || fwdSpeed() < 0.5)) break;
  }
  keys.f = false;
  if (!hit) fail("head-on run never reached the barrier");
  if (!back) fail("hitting the barrier head-on didn't bounce the car back");
  const z0 = car.pos.z;
  for (let k = 0; k < 90; k++) { calm(); keys.b = true; step(); }
  keys.b = false;
  if (z0 - car.pos.z < 4) fail(`after the head-on hit the car couldn't reverse away (moved ${(z0 - car.pos.z).toFixed(1)} m)`);
  else console.log(`head-on: bounced back, then reversed ${(z0 - car.pos.z).toFixed(1)} m away`);
}
// 5: standing starts beside the barrier, along every side, at the barrier segment joints and between them
{
  let n = 0, worst = 99;
  for (const side of [0, 1, 2, 3]) for (const along of [-150, -20, 33, 160, 250]) for (const gap of [0, 1.2]) for (const yaw of [0, 0.15]) for (const dir of [1, -1]) {
    const sx = side === 0 ? 1 : side === 2 ? -1 : 0, sz = side === 1 ? 1 : side === 3 ? -1 : 0, off = face - car.halfW - gap;
    const baseH = sx ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    let d = Math.atan2(sx, sz) - baseH; d = Math.atan2(Math.sin(d), Math.cos(d));
    place(sx ? sx * off : along, sz ? sz * off : along, baseH + Math.sign(d) * yaw);
    for (let k = 0; k < 5; k++) { calm(); step(); }
    for (let k = 0; k < 90; k++) { calm(); keys.f = true; step(); }
    keys.f = false;
    const sp = fwdSpeed();
    n++; worst = Math.min(worst, sp);
    if (sp < 8) fail(`stopped beside the ${["east", "north", "west", "south"][side]} barrier at ${along} (gap ${gap} m, nose ${yaw} rad toward it): only ${sp.toFixed(1)} m/s after 3 s full throttle`);
  }
  console.log(`standing starts beside the barrier: ${n}, slowest ${worst.toFixed(1)} m/s after 3 s full throttle`);
}
console.log(bad ? `laps: ${bad} problem(s)` : "laps: all good");
process.exit(bad ? 1 : 0);
