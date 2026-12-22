// check:drive — how the cars you drive feel (stage 13.1). Runs the real car physics (simVehicle) on flat ground with
// the buildings' colliders lifted, for every drivable class, and measures:
//   0-100 km/h, stopping distance from 90 km/h (and whether it stays straight), the slide and yaw rate in a full-lock
//   swerve at 126 km/h (and that it never spins out), a handbrake drift (it slides, then recovers when you let go),
//   the low-speed turning circle, how long the brake pedal takes to engage reverse, and how fast the wheel recentres.
// Usage: node scripts/check-drive.mjs [--table]   (--table prints every number; the checks below are the gate)
import { bootGame } from "./headless.mjs";
import { cpuMs } from "./cpu-time.mjs";

const m = await bootGame();
const V = m["04"], P = m["34"], L = m["01"], T = m["07"];
const table = process.argv.includes("--table");
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ok = (msg) => console.log("ok:", msg);

L.gridMap.clear();                       // no buildings: we only want the car's own behaviour
const SPOT = { x: 0, z: 0 };
const ground = m["02"].groundHeightAt;
// a long stretch of flat ground (no ramps): search the city for one
// (asked at car height 0, so a deck the car would drive up, like the stage 27.3 lake pier, rules a stretch out too)
{
  let best = null;
  for (let x = -L.HALF + 40; x < L.HALF - 40 && !best; x += 7)
    for (let z = -L.HALF + 40; z < L.HALF - 400 && !best; z += 11) {
      let flat = true;
      for (let d = -60; d < 420 && flat; d += 3) for (const dx of [-25, 0, 25]) if (Math.abs(ground(x + dx, z + d, 0)) > 0.01) { flat = false; break; }
      if (flat) best = { x, z };
    }
  if (!best) { console.error("no flat stretch found"); process.exit(1); }
  Object.assign(SPOT, best);
}

const DT = 1 / 60;
const inp = () => ({ f: false, b: false, hb: false, steer: 0, nitro: false, mthr: 0 });
function fresh(make) {
  const v = make();
  V.set_car(v);                          // the player's car (the new feel applies to the car you drive)
  v.pos.set(SPOT.x, 0, SPOT.z); v.heading = 0; v.vel.set(0, 0, 0); v.vy = 0; v.steer = 0; v.airborne = false; v.lastGH = 0;
  v.health = 100; v.wreck = false; v.racing = false; v.thrS = 0; v.brkS = 0; v.gripK = 1;
  return v;
}
const vF = (v) => v.vel.x * Math.sin(v.heading) + v.vel.z * Math.cos(v.heading);
const vR = (v) => v.vel.x * Math.cos(v.heading) - v.vel.z * Math.sin(v.heading);
// drive straight to a speed (m/s), keeping the car on the line
// (a car that can't reach it goes to 90 % of its own top speed; the car is brought back to the start every 100 m)
function getTo(v, s) {
  const i = inp(); i.f = true; let last = -1, k = 0;
  for (; k < 60 * 60 && vF(v) < s; k++) {
    P.simVehicle(v, DT, i);
    if (v.pos.z - SPOT.z > 100) { const sp = vF(v); v.pos.set(SPOT.x, 0, SPOT.z); v.heading = 0; v.vel.set(0, 0, sp); }
    if (k % 120 === 0) { if (vF(v) - last < 0.05 && vF(v) > 0.9 * last && last > 0) break; last = vF(v); }   // at its top speed
  }
  v.pos.set(SPOT.x, 0, SPOT.z); v.heading = 0; v.steer = 0;
  const sp = Math.max(Math.min(vF(v), s), 0); v.vel.set(0, 0, sp * (vF(v) < s ? 0.9 : 1));
  return sp;
}
function measure(label, make) {
  const r = { label };
  let v = fresh(make);
  // 0-100 (heavy vehicles: 0-60)
  const target = v.spec.mass >= 2 ? 16.7 : 27.8;
  let i = inp(); i.f = true; let t = 0;
  while (vF(v) < target && t < 60) { P.simVehicle(v, DT, i); t += DT; if (v.pos.z - SPOT.z > 100) { const sp = vF(v); v.pos.set(SPOT.x, 0, SPOT.z); v.heading = 0; v.vel.set(0, 0, sp); } }
  r.accel = t; r.accelTo = target > 20 ? 100 : 60;
  // first 0.25 s of throttle: the push should build, not slam in
  v = fresh(make); i = inp(); i.f = true; const a = [];
  for (let k = 0; k < 15; k++) { const s0 = vF(v); P.simVehicle(v, DT, i); a.push((vF(v) - s0) / DT); }
  r.jerk0 = a[0] / Math.max(...a);       // share of full push in the very first frame
  // braking from 90 km/h
  v = fresh(make); r.brakeFrom = getTo(v, 25); i = inp(); i.b = true;
  let dist = 0, maxSlide = 0, steps = 0; const h0 = v.heading, z0 = v.pos.z;
  while (vF(v) > 0.3 && steps < 60 * 20) { P.simVehicle(v, DT, i); maxSlide = Math.max(maxSlide, Math.abs(vR(v))); steps++; }
  dist = Math.hypot(v.pos.x - SPOT.x, v.pos.z - z0); r.stop = dist; r.stopSlide = maxSlide; r.stopYaw = Math.abs(v.heading - h0);
  // reverse: keep holding the brake once stopped
  let rt = 0; while (vF(v) > -0.5 && rt < 5) { P.simVehicle(v, DT, i); rt += DT; }
  r.revHold = rt;
  // full-lock swerve at 126 km/h for 1.2 s, then straighten for 2 s
  v = fresh(make); r.swerveFrom = getTo(v, 35); i = inp(); i.f = true; i.steer = 1;
  let maxYaw = 0, maxSl = 0, maxAng = 0, hPrev = v.heading;
  for (let k = 0; k < 72; k++) {
    P.simVehicle(v, DT, i);
    maxYaw = Math.max(maxYaw, Math.abs(v.heading - hPrev) / DT); hPrev = v.heading;
    maxSl = Math.max(maxSl, Math.abs(vR(v)));
    maxAng = Math.max(maxAng, Math.abs(Math.atan2(vR(v), Math.max(0.1, vF(v)))));
  }
  i.steer = 0;
  for (let k = 0; k < 120; k++) { P.simVehicle(v, DT, i); maxAng = Math.max(maxAng, Math.abs(Math.atan2(vR(v), Math.max(0.1, vF(v))))); }
  r.swerveYaw = maxYaw; r.swerveSlide = maxSl; r.swerveAng = (maxAng * 180) / Math.PI; r.swerveEnd = Math.abs(vR(v));
  // handbrake drift at 72 km/h: hb + steer for 0.8 s, then let go and drive on for 2 s
  v = fresh(make); getTo(v, 20); i = inp(); i.f = true; i.hb = true; i.steer = 1;
  let driftFrames = 0, peak = 0;
  for (let k = 0; k < 48; k++) { if (P.simVehicle(v, DT, i)) driftFrames++; peak = Math.max(peak, Math.abs(vR(v))); }
  i.hb = false; i.steer = 0; let rec = 0;
  for (let k = 0; k < 120; k++) { if (P.simVehicle(v, DT, i)) driftFrames++; if (Math.abs(vR(v)) < 1 && !rec) rec = (k + 1) * DT; }
  r.driftFrames = driftFrames; r.driftPeak = peak; r.driftRecover = rec || 99;
  // turning circle at 18 km/h, full lock
  v = fresh(make); getTo(v, 5); i = inp(); i.steer = 1; i.f = true;
  const xs = [], zs = [];
  for (let k = 0; k < 60 * 6; k++) { P.simVehicle(v, DT, i); if (vF(v) > 6) i.f = false; else i.f = true; xs.push(v.pos.x); zs.push(v.pos.z); }
  r.turnD = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  // steering wheel back to centre after a full turn at 72 km/h
  v = fresh(make); getTo(v, 20); i = inp(); i.f = true; i.steer = 1;
  for (let k = 0; k < 30; k++) P.simVehicle(v, DT, i);
  i.steer = 0; let ct = 0;
  while (Math.abs(v.steer) > 0.05 && ct < 3) { P.simVehicle(v, DT, i); ct += DT; }
  r.center = ct;
  // cost of one physics step
  v = fresh(make); getTo(v, 20); i = inp(); i.f = true; i.steer = 0.4;
  // the game thread's CPU time (cpu-time.mjs): beside other checks the wall clock also counted other processes' turns
  const t0 = cpuMs(); for (let k = 0; k < 3000; k++) { P.simVehicle(v, DT, i); if (k % 600 === 0) { v.pos.set(SPOT.x, 0, SPOT.z); v.heading = 0; } }
  r.us = ((cpuMs() - t0) / 3000) * 1000;
  V.disposeVehicle(v);
  return r;
}
const builds = [["Ayan GT (sports)", () => V.ownCar]];
for (const name of ["sedan", "super", "suv", "van", "truck", "bus", "bike"]) {
  const ty = T.TTYPES.find((t) => t.name === name);
  builds.push([name, () => V.buildFromTraffic(ty, 0x3366aa)]);
}
const rows = [];
for (const [label, make] of builds) rows.push(measure(label, make));
const f = (x, d = 1) => (typeof x === "number" ? x.toFixed(d) : x);
if (table) {
  console.log("class            0-100  first  stop90  slide  rev   swerve yaw  slide  angle  end   drift  peak  recov  turnD  centre  us/step");
  for (const r of rows)
    console.log(`${r.label.padEnd(16)} ${f(r.accel).padStart(5)}${r.accelTo === 60 ? "*" : " "} ${f(r.jerk0, 2).padStart(5)} ${f(r.stop).padStart(6)}m ${f(r.stopSlide, 2).padStart(5)} ${f(r.revHold, 2).padStart(4)}  ${f(r.swerveYaw, 2).padStart(5)} ${f(r.swerveSlide).padStart(6)} ${f(r.swerveAng, 0).padStart(5)}° ${f(r.swerveEnd, 2).padStart(5)} ${String(r.driftFrames).padStart(5)} ${f(r.driftPeak).padStart(5)} ${f(r.driftRecover, 2).padStart(5)} ${f(r.turnD).padStart(6)} ${f(r.center, 2).padStart(6)} ${f(r.us, 1).padStart(6)}`);
  console.log("(* = 0-60 km/h for trucks and buses; first = share of full push in the first frame of throttle; angle = worst slip angle)");
}
// --- the gate ---
const R = Object.fromEntries(rows.map((r) => [r.label.split(" ")[0], r]));
for (const r of rows) {
  const heavy = r.label === "truck" || r.label === "bus";
  if (r.jerk0 > 0.3) fail(`${r.label}: the throttle slams in (${(r.jerk0 * 100).toFixed(0)} % of full push in the first frame)`);
  if (r.stopSlide > 0.5 || r.stopYaw > 0.02) fail(`${r.label}: a hard stop slides or turns (${r.stopSlide.toFixed(2)} m/s sideways, ${r.stopYaw.toFixed(3)} rad)`);
  if (r.revHold > 0.5) fail(`${r.label}: reverse takes ${r.revHold.toFixed(2)} s to engage after stopping`);
  // Dec 14: the steering is as quick as before stage 13 again (check:steer compares old and new); full lock at
  // 126 km/h turns hard (up to ~3 rad/s, as it always did), but no quicker than at 100 km/h, and it settles once you let go
  if (r.swerveYaw > 3.2) fail(`${r.label}: full lock at 126 km/h turns it at ${r.swerveYaw.toFixed(2)} rad/s (twitchy)`);
  if (r.swerveEnd > 0.5) fail(`${r.label}: a hard swerve keeps sliding (${r.swerveEnd.toFixed(2)} m/s sideways 2 s after letting go)`);
  if (!heavy && (r.driftFrames < 20 || r.driftPeak < 3.5)) fail(`${r.label}: the handbrake doesn't slide it (${r.driftFrames} drifting frames, peak ${r.driftPeak.toFixed(1)} m/s)`);
  if (r.driftRecover > 1) fail(`${r.label}: it keeps sliding ${r.driftRecover.toFixed(2)} s after letting go of the handbrake`);
  if (r.turnD > 20) fail(`${r.label}: turning circle ${r.turnD.toFixed(1)} m at walking pace`);
  if (r.center > 0.35) fail(`${r.label}: the wheel takes ${r.center.toFixed(2)} s to recentre`);
  if (r.us > 40) fail(`${r.label}: one physics step costs ${r.us.toFixed(1)} µs`);
}
if (R.sedan.stop > 18 || R.Ayan.stop > 18) fail(`cars stop too late from 90 km/h (sedan ${R.sedan.stop.toFixed(1)} m, Ayan GT ${R.Ayan.stop.toFixed(1)} m)`);
for (const k of ["suv", "van", "truck", "bus"]) if (R[k].stop <= R.sedan.stop) fail(`${k} stops shorter than a sedan (${R[k].stop.toFixed(1)} vs ${R.sedan.stop.toFixed(1)} m)`);
if (!(R.super.accel < R.Ayan.accel && R.Ayan.accel < R.sedan.accel && R.sedan.accel < R.suv.accel && R.truck.accel < R.bus.accel))
  fail("the classes no longer keep their order off the line (supercar, sports, sedan, SUV; truck before bus)");
if (!failed) ok(`${rows.length} classes: smooth throttle, straight stops (cars ${R.sedan.stop.toFixed(0)} m, bus ${R.bus.stop.toFixed(0)} m from 90 km/h), hard swerves settle, handbrake slides and recovers`);

// AI, police and race cars keep their own handling: only the car you drive changed
{
  const ty = T.TTYPES.find((t) => t.name === "sedan");
  const other = V.buildFromTraffic(ty, 0x3366aa), mine = V.buildFromTraffic(ty, 0x3366aa);
  V.set_car(mine);
  other.pos.set(SPOT.x, 0, SPOT.z); other.heading = 0; other.vel.set(0, 0, 30); other.vy = 0; other.steer = 1; other.racing = false; other.airborne = false; other.lastGH = 0;
  const i = inp(); i.f = true; i.steer = 1; const h0 = other.heading;
  for (let k = 0; k < 6; k++) P.simVehicle(other, DT, i);
  const yaw = (other.heading - h0) / (6 * DT);
  if (yaw < 1.5) fail(`an AI-driven car's handling changed too (yaw ${yaw.toFixed(2)} rad/s at 108 km/h)`);
  else ok("AI and police cars keep their handling");
  V.disposeVehicle(other); V.disposeVehicle(mine);
}
export { rows, failed, fail, ok };
if (failed) console.error(`drive: ${failed} problem(s)`); else console.log("drive: all good");
process.exit(failed ? 1 : 0);
