// check:rampedge — a car that hits the side or back edge of a ramp, or the edge of a low deck, bumps or is turned
// aside; it never shoots up into the sky (fix Dec 14, 2026: "on the ramp, sometimes if you hit the edge with a car,
// the car jumps to the sky straight"). Headless, real game step.
// Every stunt ramp (02-city-build.js ramps) and every low raised deck edge (decks.js, up to 1.1 m high, the height
// a car climbs onto instead of treating it as a wall): the car drives at the edge from outside, at angles from
// straight on to a 75 degree glance, at 6 to 40 m/s (cars and a bike). Fails if it is ever thrown up faster than
// a real ramp could launch it at that speed, or ends up higher than such a launch could carry it. Also checks that
// driving straight up a ramp still launches you off its top as before (the jumps still work).
// Exit code 1 on any failure.   npm run check:rampedge
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const V = m["04"], P = m["05"], S = m["35"], I = m["06"], B = m["02"], T = m["07"];
const { DECKS } = await import("../src/game/decks.js");
const TRF = await import("../src/game/07-traffic.js");
let bad = 0, runs = 0;
const fail = (msg) => { bad++; if (bad <= 80) console.log("FAIL " + msg); };
let t = 0;
const step = () => { t += 1 / 60; S.step(1 / 60, t); };
const calm = () => { const W = m["11"].law; W.stars = 0; W.heat = 0; W.reports.length = 0; m["18"].pl.hp = 100; };
const keys = I.keys;
for (let k = 0; k < 30; k++) step();
P.session.mode = "drive";
const G = 22;   // the game's gravity for cars (34-vehicle-physics.js)
const MAXSLOPE = 0.32;   // the steepest stunt ramp is 3.4 m over 12 m (0.28)
function place(v, x, z, head, spd) {
  v.pos.set(x, B.groundHeightAt(x, z, 0), z); v.vy = 0; v.heading = head; v.lastGH = v.pos.y; v.steer = 0; v.airborne = false;
  v.health = 100; v.wreck = false; v.gTP = v.gTR = 0; v.bail = false;
  v.vel.set(Math.sin(head) * spd, 0, Math.cos(head) * spd);
}
// drive v from p (outside the edge) toward the edge point e at speed spd for up to 2.5 s
function hit(v, label, px, pz, ex, ez, spd) {
  const head = Math.atan2(ex - px, ez - pz);
  V.set_car(v);
  place(v, px, pz, head, spd);
  for (const q of TRF.traffic) if (Math.hypot(q.pos.x - px, q.pos.z - pz) < 60) q.pos.x += 600;   // no crossing car in the way
  const top0 = v.pos.y;
  let vyMax = 0, yMax = -Infinity, gAt = 0;
  for (let f = 0; f < 150; f++) {
    calm();
    const vf = v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading);
    keys.f = vf < spd; keys.b = false; keys.l = keys.r = false;
    step();
    if (v.vy > vyMax) vyMax = v.vy;
    const above = v.pos.y - top0;
    if (above > yMax) { yMax = above; gAt = v.pos.y; }
  }
  keys.f = false;
  runs++;
  // what a real ramp could do at this speed: launch at most MAXSLOPE * speed up (plus a little for throttle and
  // the suspension), and that launch carries it at most v^2 / 2g above the top of whatever it was on
  const sp = Math.max(spd, Math.hypot(v.vel.x, v.vel.z));
  const vyCap = MAXSLOPE * sp + 3, hCap = (vyCap * vyCap) / (2 * G);
  return { vyMax, yMax, vyCap, hCap, label, gAt };
}
const sedan = V.buildFromTraffic(T.TTYPES.find((q) => q.name === "sedan"), 0x888888);
const bike = V.buildFromTraffic(T.TTYPES.find((q) => q.name === "bike"), 0x888888);
for (const v of [sedan, bike]) if (!V.vehicles.includes(v)) V.vehicles.push(v);
const riders = [["own car", V.ownCar], ["sedan", sedan], ["bike", bike]];
const SPEEDS = [6, 15, 25, 40], ANGLES = [0, 30, 55, 75];
let worst = null;
const judge = (r, edgeH) => {
  const hLim = Math.max(edgeH, 0) + r.hCap + 0.6;
  const over = Math.max(r.vyMax / r.vyCap, r.yMax / hLim);
  if (!worst || over > worst.over) worst = { ...r, over, hLim };
  if (r.vyMax > r.vyCap) fail(`${r.label}: thrown up at ${r.vyMax.toFixed(1)} m/s (a real ramp at this speed: at most ${r.vyCap.toFixed(1)})`);
  else if (r.yMax > hLim) fail(`${r.label}: went ${r.yMax.toFixed(1)} m up (at most ${hLim.toFixed(1)})`);
};
// 1. stunt ramps: the two long sides and the high back
const RS = B.ramps;
for (const [ri, R] of (process.env.ONLY_JUMP ? [] : RS.entries())) {
  const fx = Math.sin(R.yaw), fz = Math.cos(R.yaw), rx = Math.cos(R.yaw), rz = -Math.sin(R.yaw);   // up the ramp, across it
  const at = (lx, lz) => [R.x + rx * lx + fx * lz, R.z + rz * lx + fz * lz];
  const edges = [];
  for (const side of [-1, 1]) for (const k of [0.3, 0.55, 0.8]) edges.push({ e: at(side * R.w / 2, R.l * k), n: [rx * side, rz * side], h: R.h * k, tan: [fx, fz] });
  edges.push({ e: at(0, R.l), n: [fx, fz], h: R.h, tan: [rx, rz] });   // the back: a wall, it must stay one
  for (const E of edges) for (const a of ANGLES) for (const sgn of a ? [-1, 1] : [1]) {
    const ar = (a * sgn) / 57.3;
    // approach from outside: back along the outward normal, turned by the angle along the edge
    const dx = E.n[0] * Math.cos(ar) + E.tan[0] * Math.sin(ar), dz = E.n[1] * Math.cos(ar) + E.tan[1] * Math.sin(ar);
    for (const spd of SPEEDS) {
      const [rn, v] = riders[(ri + a + spd) % riders.length];
      const back = 4 + spd * 0.25;
      judge(hit(v, `ramp ${ri} edge (${E.h.toFixed(1)} m high) at ${a * sgn} deg, ${spd} m/s, ${rn}`, E.e[0] + dx * back, E.e[1] + dz * back, E.e[0], E.e[1], spd), R.h);   // up onto the side it may drive on up the ramp: judged against the ramp's top
    }
  }
}
// 2. low raised decks (a platform up to 1.1 m above the ground next to it): drive at each side's middle
let nd = 0;
for (const d of (process.env.ONLY_JUMP ? [] : DECKS)) {
  if (d.ya !== d.yb) continue;
  const cx = (d.x0 + d.x1) / 2, cz = (d.z0 + d.z1) / 2;
  const sides = [[cx, d.z0, 0, -1], [cx, d.z1, 0, 1], [d.x0, cz, -1, 0], [d.x1, cz, 1, 0]];
  for (const [ex, ez, nx, nz] of sides) {
    const ox = ex + nx * 0.6, oz = ez + nz * 0.6;
    const below = B.groundHeightAt(ox, oz, 0);
    const rise = d.ya - below;
    if (rise < 0.15 || rise > 1.1) continue;
    let flat = true;   // a flat run-up all the way (a stage 27.3 hill in front is a slope, not an edge)
    for (let k = 0; k <= 24 && flat; k += 0.5) if (Math.abs(B.groundHeightAt(ox + nx * k, oz + nz * k, 0) - below) > 0.1) flat = false;
    if (!flat) continue;
    if (nd++ > 40) break;
    for (const a of [0, 50]) for (const spd of [10, 30]) {
      const ar = a / 57.3, tx = -nz, tz = nx;
      const dx = nx * Math.cos(ar) + tx * Math.sin(ar), dz = nz * Math.cos(ar) + tz * Math.sin(ar);
      const back = 4 + spd * 0.25;
      judge(hit(V.ownCar, `deck edge (${rise.toFixed(2)} m) at ${a} deg, ${spd} m/s`, ex + dx * back, ez + dz * back, ex, ez, spd), rise);
    }
  }
}
// 3. the jumps still work: straight up the longest ramp at 30 m/s, the car leaves the top and flies
{
  const R = [...RS].sort((a, b) => b.l - a.l)[0];
  const fx = Math.sin(R.yaw), fz = Math.cos(R.yaw);
  const v = V.ownCar; V.set_car(v);
  place(v, R.x - fx * 20, R.z - fz * 20, R.yaw, 30);
  let maxAbove = 0, vyLeave = 0;
  for (let f = 0; f < 200; f++) {
    calm(); keys.f = true; step();
    const s = (v.pos.x - R.x) * fx + (v.pos.z - R.z) * fz;
    if (s > R.l && s < R.l + 1.5 && v.airborne) vyLeave = Math.max(vyLeave, v.vy);
    if (s > R.l) maxAbove = Math.max(maxAbove, v.pos.y - R.h);
  }
  keys.f = false;
  if (vyLeave < 4) fail(`driving straight up a ${R.h} m ramp at 30 m/s it leaves the top at only ${vyLeave.toFixed(1)} m/s up (the jump is gone)`);
  console.log(`ramp jump at 30 m/s: leaves the top at ${vyLeave.toFixed(1)} m/s up, flies ${maxAbove.toFixed(1)} m above it`);
}
if (worst) console.log(`worst: ${worst.label}: up ${worst.vyMax.toFixed(1)} m/s (cap ${worst.vyCap.toFixed(1)}), ${worst.yMax.toFixed(1)} m (cap ${worst.hLim.toFixed(1)})`);
console.log(`${runs} edge hits on ${RS.length} ramps and ${Math.min(nd, 41)} deck edges`);
if (bad) { console.log(`rampedge: ${bad} problem(s)`); process.exit(1); }
console.log("rampedge: all good");
process.exit(0);
