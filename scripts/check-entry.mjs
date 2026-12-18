// check:entry — getting into a car never stalls the game.
// The slow first-time work (seat fitting per vehicle design, building the raceway, compiling shaders) must all
// be done by the start-up warm-up (src/game/39-warmup.js), so the first time you get into any vehicle is as
// quick as the second.
import { bootGame } from "./headless.mjs";
import { doorSeat } from "../src/game/seat-fit.js";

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
const timeSeats = (v) => { let worst = 0; for (const d of entryDoors(v)) { const a = performance.now(); doorSeat(v, d); worst = Math.max(worst, performance.now() - a); } return worst; };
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
const frame = () => { t += 1 / 60; const a = performance.now(); S.step(1 / 60, t); G.renderFrame(1 / 60); return performance.now() - a; };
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
  ok(`${label}: in after ${k} frames, slowest frame ${worst.toFixed(1)} ms`);
  P.startExit(); let j = 0; while (P.session.mode !== "foot" && j++ < 600) frame();
}
enter(V.ownCar, "own car");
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
if (failed) { console.error(`entry: ${failed} problem(s)`); process.exit(1); }
console.log("entry: all good");
process.exit(0);
