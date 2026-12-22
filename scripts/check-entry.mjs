// check:entry — getting into a car never stalls the game.
// The slow first-time work (seat fitting per vehicle design, building the raceway, compiling shaders) must all
// be done by the start-up warm-up (src/game/39-warmup.js), so the first time you get into any vehicle is as
// quick as the second.
import { bootGame } from "./headless.mjs";
import { cpuClock, cpuMs } from "./cpu-time.mjs";
import { doorSeat } from "../src/game/seat-fit.js";

// warm.ms (39-warmup.js) counts the game thread's CPU time too (work-clock.js): beside other checks the wall clock read
// the raceway's job at 1.5 to 1.8 s
globalThis.__ddWorkClock = cpuMs;
const m = await bootGame();
const V = m["04"], P = m["05"], S = m["35"], Z = m["00"], G = m["21"], T = m["07"], R = m["27"], W = m["39"];
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ok = (msg) => console.log("ok:", msg);

// 1. the warm-up covers the raceway, every drivable design and the shaders
const names = W.warm.jobs.map((j) => j[0]);
for (const want of ["raceway", "shaders", "design police", "design ambulance", "design fire truck", ...T.TTYPES.filter((t) => !t.bike).map((t) => `design ${t.name}`)])
  if (!names.includes(want)) fail(`warm-up has no "${want}" job`);
if (R.TRK.built) fail("the raceway was built before the warm-up ran (it should wait for the first frames)");
const t0 = performance.now();
W.warmupAll();
const total = performance.now() - t0;
if (!W.warm.done) fail("warm-up didn't finish");
if (!R.TRK.built) fail("warm-up didn't build the raceway");
let worstJob = ["", 0];
for (const [k, ms] of Object.entries(W.warm.ms)) if (ms > worstJob[1]) worstJob = [k, ms];
// each job runs in one frame of the start screen: a job of seconds would freeze it (a back seat that doesn't fit)
if (worstJob[1] > 1500) fail(`warm-up job "${worstJob[0]}" took ${worstJob[1].toFixed(0)} ms (one frame each; keep every job well under a second)`);
ok(`warm-up ${total.toFixed(0)} ms in ${Object.keys(W.warm.ms).length} jobs, longest "${worstJob[0]}" ${worstJob[1].toFixed(0)} ms`);

// 2. every door you can get in by is already fitted: a fitted seat is a cache hit (well under a millisecond)
const entryDoors = (v) => {
  const out = [0];
  if (v.isBike || v.isHeli || v.doors.length < 2) return out;
  let f = -1;
  for (let k = 1; k < v.doors.length; k++) if (v.doors[k].side !== v.doors[0].side && (f < 0 || v.doors[k].hingeZ > v.doors[f].hingeZ)) f = k;
  if (f > 0) out.push(f);
  return out;
};
// in the game thread's CPU time (cpu-time.mjs; it moves in scheduler ticks, so a cache hit of a few µs can read up to
// one tick, 1 to 4 ms, still under the 5 ms bar): the wall clock also counted other processes' turns
const timeSeats = (v) => { let worst = 0; for (const d of entryDoors(v)) { const a = cpuMs(); doorSeat(v, d); worst = Math.max(worst, cpuMs() - a); } return worst; };
const builds = [["own car", () => V.ownCar, false]];
for (const ty of T.TTYPES) if (!ty.bike) builds.push([ty.name, () => V.buildFromTraffic(ty, 0x3366aa), true]);
builds.push(["police", () => m["12"].buildPolice(), true], ["ambulance", () => V.buildEmergency("ems"), true], ["fire truck", () => V.buildEmergency("fire"), true]);
for (const [label, make, temp] of builds) {
  const v = make();
  const ms = timeSeats(v);
  if (ms > 5) fail(`${label}: its seat was fitted on first entry (${ms.toFixed(0)} ms), not at start-up`);
  if (temp) V.disposeVehicle(v);
}
ok(`seats ready for ${builds.length} designs`);

// 3. a real first entry: no new shader programs, no long frame
let t = 0;
// a frame's cost in the game thread's CPU time (cpu-time.mjs): beside other checks, the wall clock also counted the
// time the machine spent on other processes mid-frame (6 ms frames read 60 to 170 ms)
const frame = () => { t += 1 / 60; const a = cpuMs(); S.step(1 / 60, t); G.renderFrame(1 / 60); return cpuMs() - a; };
for (let i = 0; i < 30; i++) frame();
const pl = P.player;
const progs = () => Z.renderer.info.programs.length;
function enter(v, label) {
  const L = m["11"].law; L.stars = 0; L.heat = 0; L.reports.length = 0;
  P.session.mode = "foot"; pl.down = 0; pl.tumble = null;
  const c = Math.cos(v.heading), s = Math.sin(v.heading);
  pl.pos.set(v.pos.x + 3 * c, 0, v.pos.z - 3 * s); pl.seq = { phase: "idle", t: 0 };
  for (let i = 0; i < 10; i++) frame();
  const p0 = progs();
  P.startEnter(v);
  let k = 0, worst = 0;
  while (P.session.mode !== "drive" && k++ < 60 * 25) { v.vel.set(0, 0, 0); worst = Math.max(worst, frame()); }
  for (let i = 0; i < 30; i++) worst = Math.max(worst, frame());
  if (P.session.mode !== "drive") fail(`${label}: never got in`);
  if (progs() !== p0) fail(`${label}: ${progs() - p0} shader program(s) compiled on first entry`);
  // a stall was 60-400 ms; a normal frame here is a few ms (CI machines are slower, so the bar is loose)
  if (worst > 45) fail(`${label}: a frame took ${worst.toFixed(0)} ms while getting in`);
  ok(`${label}: in after ${k} frames, slowest frame ${worst.toFixed(1)} ms (${cpuClock})`);
  P.startExit(); let j = 0; while (P.session.mode !== "foot" && j++ < 600) frame();
}
enter(V.ownCar, "own car");
// the holsters are refitted to the body (holsters.js measureBody + place, 10-20 ms) only when the body itself changes:
// a hand piece shown or hidden (the fist that grips a car door or a gun) moves nothing under a holster. It did refit
// them, and that landed in the frame the door opened (own car: 30-52 ms frames; entry-perf.md)
{
  const H = await import("../src/game/holsters.js");
  const { Mesh, BoxGeometry, MeshStandardMaterial } = await import("three");
  const rig = pl.rig, C = { holR: null, holL: null, sling: null, back: null };
  const gen = () => { H.updateCarry(rig, C, null, false, 1); return rig.carryV.gen; };
  const g0 = gen();
  const piece = (parent) => { const o = new Mesh(new BoxGeometry(0.05, 0.05, 0.05), new MeshStandardMaterial()); parent.add(o); return o; };
  const f0 = failed, fist = piece(rig.armR);
  if (gen() !== g0) fail("a hand piece shown on the arm refitted the holsters (a 10-20 ms frame on every car door)");
  fist.visible = false;
  if (gen() !== g0) fail("a hand piece hidden on the arm refitted the holsters");
  rig.armR.remove(fist);
  const belt = piece(rig.hips);   // a change on the body itself still refits them
  if (gen() === g0) fail("a new piece on the hips didn't refit the holsters");
  rig.hips.remove(belt); gen();
  if (failed === f0) ok("holsters refit for body changes only, not for a hand piece");
}
for (const v of V.vehicles.filter((v) => v !== V.ownCar && !v.isHeli && !v.ai?.active).slice(0, 3)) enter(v, `${v.name} nearby`);

// A hidden root must cost no subtree updates. Waking it must position its
// children in the current frame, even if it moved while parked.
{
  const { Scene, Group } = await import("three");
  const world = new Scene(), root = new Group(), child = new Group();
  world.add(root); root.add(child);
  root.visible = false; root.position.x = 12; child.position.x = 3;
  G.updateVisibleRoots(world);
  if (child.matrixWorld.elements[12] !== 0) fail("hidden subtree was traversed");
  root.visible = true;
  G.updateVisibleRoots(world);
  if (child.matrixWorld.elements[12] !== 15) fail("stale matrix when waking hidden root");
}
const auto = { ema: 36 };
for (let i = 0; i < 25; i++) G.autoBudget(auto, 36);
if (auto.economy) fail("short frame spike changed quality");
for (let i = 0; i < 20; i++) G.autoBudget(auto, 36);
if (!auto.economy) fail("no relief after sustained load");
auto.ema = 16;
for (let i = 0; i < 300; i++) G.autoBudget(auto, 16);
if (auto.economy) fail("full quality did not recover");
auto.ema = 45; auto.lockScale = true;
for (let i = 0; i < 60; i++) G.autoBudget(auto, 45);
if (auto.economy) fail("fixed resolution was overridden");
const budget = { frameMs: 16 };
const saved = ms => Array.from({length:120}, () => G.renderBudget(budget,ms/1000)).filter(Boolean).length;
if (saved(16) || saved(32) < 50 || saved(32) !== 60 || saved(16) > 20)
  fail("adaptive reflection budget did not react to sustained load and recover");
else ok("adaptive rendering: 60 reflection captures per 120 sustained slow frames, full rate recovered");

// Quality drops in stages and has a slower recovery path. Thresholds
// operate on the measured frame-time average, not a single long frame.
{
  const budget = { ema: 36 };
  const run = (ms, n) => { budget.ema = ms; for (let i=0;i<n;i++) G.autoBudget(budget, ms); };
  run(36, 45);
  if (!budget.economy || budget.coarseBloom) fail("skipped first quality tier");
  run(36, 50);
  if (!budget.coarseBloom) fail("sustained load did not reduce bloom");
  run(25, 150);
  if (!budget.coarseBloom) fail("quality flickered in neutral range");
  run(16, 190);
  if (!budget.economy || budget.coarseBloom) fail("glow did not recover before AO");
  run(16, 100);
  if (budget.economy) fail("no recovery to full effects");
  run(36, 95);
  budget.lockScale = true;
  run(36, 1);
  if (budget.coarseBloom || budget.economy || budget.bloomTime) fail("manual graphics retained adaptive state");
}

// Check the actual main render, not just the budget function. A slow
// moving scene must never present an old vehicle shadow.
const renderer = Z.renderer, render = renderer.render;
let refreshed = 0;
renderer.render = function(scene, camera) {
  if (scene === Z.scene && camera === Z.camera && this.shadowMap.needsUpdate) refreshed++;
  return render.call(this,scene,camera);
};
try {
  for (let i=0; i<40; i++) {
    renderer.shadowMap.needsUpdate = false;
    G.renderFrame(1/30);
  }
} finally { renderer.render = render; }
if (refreshed !== 40) fail("stale shadows during slow frames: " + refreshed + "/40");
else ok("current shadow map on all 40 slow frames");
// The graphics stub has no HDR framebuffer. Exercise the actual bloom
// chain with target stand-ins, verifying dependencies and pixel counts.
{
  const oldDown = G.down.slice(), oldUp = G.up.slice();
  const target = i => ({ width: 1920 >> (i+1), height: 1080 >> (i+1), texture: {} });
  for (let i=0;i<5;i++) G.down[i] = target(i);
  for (let i=0;i<4;i++) G.up[i] = target(i);
  function measure(level) {
    const input = {}, written = new Set([input]);
    let pixels = 0, passes = 0;
    const out = G.renderBloom(input, 1920, 1080, level, (mat, dest) => {
      if (!written.has(mat.uniforms.tSrc.value) || (mat === G.upMat && !written.has(mat.uniforms.tAdd.value)))
        fail("bloom read a stale target");
      written.add(dest.texture);
      pixels += dest.width * dest.height;
      passes++;
    });
    if (!written.has(out) || out !== G.up[level].texture || passes !== 9 - 2*level) fail("wrong glow chain output");
    return pixels;
  }
  try {
    const full = measure(0), reduced = measure(1);
    if (reduced > .26 * full || measure(0) !== full) fail("bloom cost or recovery");
    else ok("1080p bloom target pixels " + full + " to " + reduced + " and back");
  } finally {
    G.down.splice(0, G.down.length, ...oldDown);
    G.up.splice(0, G.up.length, ...oldUp);
  }
}
if (failed) { console.error(`entry: ${failed} problem(s)`); process.exit(1); }
console.log("entry: all good");
process.exit(0);
