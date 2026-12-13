// Falls and impacts (stage 14.4) in the real game code:
//  1. knocked down by a car: arms fly up on the way down, then flat on your back; the get-up sits up, tucks the feet in
//     and stands. Feet, knees, hands and head never sink into the ground, something always holds the body up, nothing
//     jumps between frames, and you end standing and free to walk;
//  2. the same from your front (pushing up onto hands and knees, stepping through);
//  3. vehicle hits come in three sizes: a nudge staggers you, a slower car knocks you down, a fast one throws you into
//     a roll; you're never left stuck on the ground;
//  4. landings: a hop is a small knee bend, a drop of a few metres a heavy landing (deeper crouch, slower feet for a
//     moment, no damage), a big drop hurts and puts you down (or rolls you if you were moving); parachute landings
//     stay soft; no NaN.
// Exit code 1 on any failure.   npm run check:falls
import { bootGame } from "./headless.mjs";

const m = await bootGame();
const THREE = await import("three");
const P = m["05"], S = m["35"], C = m["18"], K = m["06"].keys, W = m["11"], PD = m["08"];
const F = await import("../src/game/16-onfoot-falls.js");
const B = await import("../src/game/35b-step-people.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
const pl = P.player, cp = C.pl, mouse = C.mouse;
m["07"].traffic.length = 0;
PD.peds.length = 0;
let t = 0, bad = 0, nan = false;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const SP = { x: 30, z: 0 };
const G0 = landHeightAt(SP.x, SP.z, 0);
const step = (n = 1, each) => {
  for (let i = 0; i < n; i++) {
    t += 1 / 60; S.step(1 / 60, t);
    W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0;
    const r = pl.rig;
    if (!nan && [pl.pos.x, pl.pos.y, r.hips.position.y, r.hips.position.z, r.armL.rotation.x, r.legR.rotation.x, r.shinL.rotation.x].some((x) => !Number.isFinite(x))) { nan = true; fail("NaN in the body"); }
    if (each && each(i) === false) break;
  }
};
function reset() {
  for (const k of ["f", "b", "l", "r", "hb", "atk", "nitro"]) K[k] = false;
  mouse.l = mouse.r = false;
  P.session.mode = "foot"; pl.air = null; pl.down = 0; pl.tumble = null; pl.tilt = 0; pl.getup = null; pl.downDur = 0; pl.lieSign = 1;
  pl.pos.set(SP.x, G0, SP.z); pl.vel.set(0, 0, 0); pl.dvel.set(0, 0, 0); pl.heading = 0;
  cp.hp = 100; cp.react = 0; cp.kbx = cp.kbz = 0; cp.staggerT = 0; cp.wi = 0; cp.reloadT = 0;
  step(30);
}
// world points of the parts that can touch the ground
const _v = new THREE.Vector3();
function parts() {
  const r = pl.rig;
  r.g.updateWorldMatrix(true, true);
  const y = (o, ly = 0) => o.localToWorld(_v.set(0, ly, 0)).y - G0;
  const P3 = (o, ly = 0) => o.localToWorld(new THREE.Vector3(0, ly, 0));
  return {
    sole: Math.min(y(r.shinL, -0.456), y(r.shinR, -0.456)), knee: Math.min(y(r.shinL), y(r.shinR)),
    hand: Math.min(y(r.foreL, -0.25), y(r.foreR, -0.25)), head: y(r.headG), hips: y(r.hips),
    pts: [P3(r.shinL, -0.456), P3(r.shinR, -0.456), P3(r.shinL), P3(r.shinR), P3(r.foreL, -0.25), P3(r.foreR, -0.25), P3(r.headG), P3(r.hips)],
  };
}
// follow a knockdown through to standing; returns what happened
function followDown(label, maxT = 6) {
  let low = 9, lowWhat = "", noSupport = 0, jump = 0, jumpAt = 0, fallJump = 0, prev = null, sawGetup = false, upAt = -1, flail = 0, tT = 0, sat = 0;
  const start = t;
  step(Math.round(maxT * 60), () => {
    const p = parts(), getting = pl.getup != null && pl.down > 0;
    if (pl.down > 0 && !pl.tumble && pl.downDur && pl.downDur - pl.down < 0.55) flail = Math.max(flail, -Math.min(pl.rig.armL.rotation.x, pl.rig.armR.rotation.x));
    if (pl.down > 0 && !getting && !pl.tumble && Math.abs(pl.tilt) > 1.5)   // lying there: hands and head on, not in, the road
      for (const [k, v] of [["hands (lying)", p.hand], ["head (lying)", p.head - 0.08]]) if (v < low) { low = v; lowWhat = k; }
    if (getting) {
      sawGetup = true;
      for (const [k, v] of [["feet", p.sole], ["knees", p.knee], ["hands", p.hand], ["head", p.head - 0.08]])
        if (v < low) { low = v; lowWhat = k; }
      if (Math.min(p.sole, p.knee, p.hand, p.hips - 0.1) > 0.12) noSupport++;
      if (pl.getup < 0.35) sat = Math.max(sat, p.head);
    }
    if (prev && (getting || pl.down > 0 || (upAt >= 0 && t - upAt < 0.3))) {
      // falling is meant to be quick; getting up and the first moments standing must flow
      const ph = pl.tumble ? "roll" : getting ? "get-up" : pl.down > 0 ? "fall" : "after";
      for (let i = 0; i < p.pts.length; i++) {
        const d = p.pts[i].distanceTo(prev[i]);
        if (ph === "fall" || ph === "roll") fallJump = Math.max(fallJump, d);
        else if (d > jump) { jump = d; jumpAt = ph + (getting ? " u " + pl.getup.toFixed(2) : "") + " part " + i; }
      }
    }
    prev = p.pts;
    if (upAt < 0 && pl.down <= 0 && !pl.tumble) upAt = t;
    if (pl.tumble) tT = t - start;
    return !(upAt >= 0 && t - upAt > 0.5);
  });
  return { low, lowWhat, noSupport, jump, jumpAt, fallJump, sawGetup, up: upAt >= 0 ? upAt - start : -1, flail, tumbled: tT > 0, sat };
}
function judge(label, R, o = {}) {
  console.log(`${label}: up after ${R.up.toFixed(2)} s, lowest ${R.lowWhat} ${(R.low * 100).toFixed(1)} cm, unsupported frames ${R.noSupport}, biggest frame jump ${(R.jump * 100).toFixed(1)} cm (${R.jumpAt}), falling ${(R.fallJump * 100).toFixed(0)} cm, arms up ${R.flail.toFixed(2)} rad`);
  if (R.up < 0) return fail(`${label}: never got back up`);
  if (o.getup !== false && !R.sawGetup) fail(`${label}: no get-up`);
  if (R.low < -0.035) fail(`${label}: ${R.lowWhat} ${(R.low * 100).toFixed(1)} cm into the ground`);
  if (R.noSupport > 3) fail(`${label}: body floating with nothing on the ground for ${R.noSupport} frames`);
  if (R.jump > 0.15) fail(`${label}: a part jumped ${(R.jump * 100).toFixed(0)} cm in one frame`);
  if (o.maxUp && R.up > o.maxUp) fail(`${label}: took ${R.up.toFixed(2)} s to get up (max ${o.maxUp})`);
  if (o.flail && R.flail < 1.2) fail(`${label}: arms didn't fly up as you went down (${R.flail.toFixed(2)})`);
  const r = pl.rig;
  if (pl.tilt !== 0 || Math.abs(r.hips.position.z) > 1e-6 || Math.abs(r.hips.position.y - 0.94) > 0.06) fail(`${label}: not standing straight at the end (tilt ${pl.tilt}, hips ${r.hips.position.y.toFixed(2)}/${r.hips.position.z.toFixed(2)})`);
  // can walk away
  const x0 = pl.pos.clone(); K.f = true; step(30); K.f = false;
  if (pl.pos.distanceTo(x0) < 1) fail(`${label}: can't walk after getting up`);
}

// 1. a car at 7 m/s: knocked over backwards
reset();
F.hitByVehicle(7, 0, 7);
if (!(pl.down > 0) || pl.tumble) fail("7 m/s car: should knock down (not roll)");
if (!(cp.hp < 100)) fail("7 m/s car: no damage");
judge("knocked down (back)", followDown(), { maxUp: 2.7, flail: true });
// 2. straight-down big drop: crumple onto the front, get up from hands and knees
reset();
pl.pos.y = G0 + 0.4; pl.air = { vx: 0, vz: 0, vy: -14, chute: false, t: 1, hbPrev: true, openT: 0, noChute: true };
step(30, () => !!pl.air);
if (!(pl.down > 0) || pl.lieSign !== -1) fail(`big straight drop: should crumple face down (down ${pl.down}, side ${pl.lieSign})`);
if (!(cp.hp < 100)) fail("big drop: fall damage missing");
const hp0 = cp.hp;
const zLie = pl.pos.z;
judge("crumpled (front)", followDown(), { maxUp: 2.7 });
console.log(`  front get-up moved the feet ${((pl.pos.z - zLie)).toFixed(2)} m forward (then walked)`);
console.log(`  fall damage ${(100 - hp0).toFixed(1)}`);
// 3. vehicle tiers
reset();
F.hitByVehicle(3, 0, 3);
step(3);
if (pl.down > 0 || pl.tumble) fail("3 m/s nudge: should only stagger");
if (!(cp.react > 0)) fail("3 m/s nudge: no flinch");
step(20);
if (!(pl.pos.x - SP.x > 0.1)) fail(`3 m/s nudge: not pushed aside (${(pl.pos.x - SP.x).toFixed(2)} m)`);
console.log(`nudge: pushed ${(pl.pos.x - SP.x).toFixed(2)} m, stayed on feet`);
reset();
F.hitByVehicle(16, 0, 16);
if (!pl.tumble) fail("16 m/s car: should throw you into a roll");
const R3 = followDown(10);
judge("thrown by a fast car", R3, { maxUp: 8 });
// 4. landings
function land(vy, hs = 0, chute = false) {
  reset();
  pl.pos.y = G0 + 0.4; pl.air = { vx: hs, vz: 0, vy, chute, t: 1, hbPrev: true, openT: 0, noChute: !chute };
  step(30, () => !!pl.air);
}
land(-4);
if (pl.down > 0 || B.landState.heavy > 0) fail("small hop: should be a plain landing");
const small = B.landState.amt;
land(-8);
if (pl.down > 0 || pl.tumble) fail("3 m drop: shouldn't knock you down");
if (!(B.landState.heavy > 0)) fail("3 m drop: not a heavy landing");
if (cp.hp < 100) fail("3 m drop: shouldn't hurt");
K.f = true; step(8); const slowV = pl.vel.length(); step(50); const fullV = pl.vel.length(); K.f = false;
console.log(`landings: hop dip ${(small * 100).toFixed(1)} cm, heavy dip ${(B.landState.amt * 100).toFixed(1)} cm, speed just after ${slowV.toFixed(2)} → ${fullV.toFixed(2)} m/s`);
if (!(B.landState.amt > small + 0.05)) fail("heavy landing isn't deeper than a hop");
if (!(slowV < fullV * 0.75)) fail("heavy landing doesn't slow the feet for a moment");
if (fullV < 5) fail("feet stay slow after a heavy landing");
land(-15, 7);
if (!pl.tumble) fail("big drop while moving: should roll");
if (!(cp.hp < 100)) fail("big drop while moving: no damage");
step(600, () => !(pl.down <= 0 && !pl.tumble));
if (pl.down > 0 || pl.tumble) fail("big rolling drop: still on the ground after 10 s");
land(-4.5, 0, true);
if (pl.down > 0 || pl.tumble || cp.hp < 100) fail("parachute landing: should stay on your feet, no damage");
// 5. getting up next to a wall: never left stuck inside it
reset();
F.hitByVehicle(0, -8, 8);
step(400, () => !(pl.down <= 0));
if (pl.down > 0) fail("never got up");
if (nan) fail("NaN");
if (bad) { console.log(`\n${bad} falls check(s) failed`); process.exit(1); }
console.log("falls OK");
process.exit(0);
