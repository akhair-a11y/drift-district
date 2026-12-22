// warm-up: do the slow first-time work while the start screen is up, so the game never stalls
// the first time you get into a car or drive near the raceway.
//
// Three things used to run the first time they were needed, mid-game:
//  - seat fitting (seat-fit.js): ray-casts a few thousand probe points per vehicle design the first time
//    someone sits in one (60-80 ms per design);
//  - the raceway (27-race-track.js buildTrack): built the first time you drove within 30 m of Race HQ (300-400 ms);
//  - shader programs: compiled by the GPU driver the first time a material is drawn (can be 50-300 ms each).
// Here each runs once, right after start-up, behind the loading screen (a few jobs per animation frame, up to
// BUDGET ms). Then two more jobs: every texture is sent to the GPU, and one full frame is drawn with every object
// shown and nothing culled, through the real render path (so every shader is built for the target it is really
// drawn to, shadows and post effects included). Only then does the loading screen let you start (boot.ready in
// ctx.js), and the graphics' frame-time history is reset so the slow loading frames don't lower the resolution.
// Last, the loading screen stays up for SETTLE more frames of the real game loop (world, traffic, people, rendering):
// the browser's JavaScript engine speeds code up only after it has run a while, so without this the first seconds
// of play ran up to twice as slow on the CPU as the same spot later (QA, Dec 14; check:start).
// warmupAll() runs them all at once (scripts/check-entry.mjs uses it, then checks that getting into each vehicle
// is quick). check:start plays the first 10 seconds and compares them with steady play.
import { boot, ui } from "./ctx.js";
import { camera, renderer, scene } from "./00-scene.js";
import { gfx, renderFrame, sizeTargets } from "./21-graphics.js";
import { buildEmergency, buildFromTraffic, disposeVehicle, vehicles } from "./04-vehicles.js";
import { TTYPES } from "./07-traffic.js";
import { buildPolice } from "./12-police.js";
import { buildTrack } from "./27-race-track.js";
import { doorSeat } from "./seat-fit.js";
import { buildTank } from "./tank.js";
import { reshade } from "./car-detail.js";
import { workMs } from "./work-clock.js";

// state owned by this file
export let warm = { jobs: [], done: false, ms: {}, total: 0 };
const BUDGET = 12;   // ms of warm-up work per animation frame (at least one job)
const SETTLE = 90;   // frames of the game loop after the jobs, still behind the loading screen (about 1.5 s)
const JOBS_SHARE = 0.9;   // of the loading bar

// the seats you get into by: the driver's door and the front door on the other side (you slide across).
// The same seats serve carjack victims and pedestrians. (Back-door and passenger seats are fitted only when a
// friend asks for a ride online; a back seat that doesn't fit takes seconds to rule out, far too long for one frame.)
function fitSeats(v) {
  if (v.isBike || !v.doors.length) return;
  doorSeat(v, 0);
  let front = -1;
  for (let k = 1; k < v.doors.length; k++)
    if (v.doors[k].side !== v.doors[0].side && (front < 0 || v.doors[k].hingeZ > v.doors[front].hingeZ)) front = k;
  if (front > 0) doorSeat(v, front);
}
// build a throwaway copy of a design, fit its seats, compile its materials, then remove it
function warmDesign(build) {
  const v = build();
  try {
    v.group.position.set(0, -500, 0);   // out of sight, for the one frame it may exist
    fitSeats(v);
    compileAll();
  } finally {
    disposeVehicle(v);
  }
}
function compileAll() {
  try { renderer.compile(scene, camera); } catch (e) { /* no GPU (tests) or lost context: nothing to warm */ }
}

function makeJobs() {
  const jobs = [];
  jobs.push(["raceway", () => buildTrack()]);
  for (const v of vehicles.slice()) jobs.push([`seats ${v.name || v.kind}`, () => fitSeats(v)]);   // own car, helicopters
  const seen = new Set();
  for (const ty of TTYPES) {
    if (ty.bike || seen.has(ty.name)) continue;
    seen.add(ty.name);
    jobs.push([`design ${ty.name}`, () => warmDesign(() => buildFromTraffic(ty, 0x808080))]);
  }
  jobs.push(["design police", () => warmDesign(buildPolice)]);
  jobs.push(["design ambulance", () => warmDesign(() => buildEmergency("ems"))]);
  jobs.push(["design fire truck", () => warmDesign(() => buildEmergency("fire"))]);
  jobs.push(["design tank", () => warmDesign(() => buildTank())]);   // stage 25
  // a dent re-shades the body (car-detail.js); run it once per car here so the first crash doesn't stutter
  jobs.push(["dent shading", () => { for (const v of vehicles) for (const d of v.dents || []) reshade(d.geo); }]);
  jobs.push(["shaders", compileAll]);
  jobs.push(["textures", uploadTextures]);
  jobs.push(["full frame", fullFrame]);
  return jobs;
}
// every texture any material uses (maps and shader uniforms), sent to the GPU now rather than on first sight
function uploadTextures() {
  const seen = new Set();
  const add = (t) => { if (t && t.isTexture && !t.isCubeTexture && !t.isRenderTargetTexture && !seen.has(t) && t.image !== undefined) seen.add(t); };
  scene.traverse((o) => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) {
      for (const k in m) { const v = m[k]; if (v && v.isTexture) add(v); }
      if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (v && v.isTexture) add(v); }
    }
  });
  try { for (const t of seen) renderer.initTexture(t); } catch (e) { /* no GPU */ }
  warm.textures = seen.size;
}
// one frame through the real render path with every object drawn (hidden ones shown, nothing culled), so each
// shader is built for the target it's really drawn to (screen, HDR target, reflection cube, shadow map), and
// every buffer is uploaded. Lights keep their visibility: the number of lights is part of every shader.
export function fullFrame() {
  const shown = [], culled = [];
  scene.traverse((o) => {
    if (!o.visible && !o.isLight) { shown.push(o); o.visible = true; }
    if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
  });
  try { renderFrame(0); } catch (e) { /* no GPU */ } finally {
    for (const o of shown) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
  }
  warm.drawn = shown.length;
}
// the loading frames are slow on purpose: don't let them push the dynamic resolution down
function settleGraphics() {
  if (!gfx) return;
  gfx.ema = 16; gfx.slowT = 0; gfx.fastT = 0; gfx.lastT = 0;
  if (!gfx.lockScale && gfx.maxScale && gfx.scale < gfx.maxScale) { gfx.scale = gfx.maxScale; if (gfx.ultra) sizeTargets(); }
}
function finish() {
  if (warm.done) return;
  warm.done = true;
  settleGraphics();
  boot.ready = true; boot.progress = 1;
  if (ui.setLoad) ui.setLoad(1);
}
function runOne() {
  const job = warm.jobs.shift();
  if (!job) return false;
  const t0 = workMs();   // the job's cost for warm.ms (work-clock.js: the wall clock in the browser)
  try { job[1](); } catch (e) { console.warn(`[warmup] ${job[0]} failed:`, e); }
  warm.ms[job[0]] = workMs() - t0;
  boot.progress = warm.total ? (1 - warm.jobs.length / warm.total) * JOBS_SHARE : JOBS_SHARE;
  return true;
}
// one animation frame's worth: jobs until BUDGET ms are used (at least one), then one settle frame each.
// Returns false when all are done.
export function warmTick(budget = BUDGET) {
  const t0 = performance.now();
  if (warm.jobs.length) { while (runOne()) if (performance.now() - t0 > budget) break; }
  else if (!warm.done) {
    warm.settled = (warm.settled || 0) + 1;
    boot.progress = JOBS_SHARE + (1 - JOBS_SHARE) * Math.min(1, warm.settled / SETTLE);
    if (warm.settled >= SETTLE) finish();
  }
  if (ui.setLoad && !boot.ready) ui.setLoad(boot.progress);
  return !warm.done;
}
// everything at once (tests): the jobs, no settle frames (there is no game loop to settle)
export function warmupAll() { while (runOne()); finish(); }

export function init() {
  warm = { jobs: makeJobs(), done: false, ms: {}, total: 0, settled: 0 };
  warm.total = warm.jobs.length;
  boot.ready = false; boot.progress = 0;
  if (typeof requestAnimationFrame !== "function" || globalThis.__DD_HEADLESS) { boot.ready = true; return; }   // headless: checks drive it (check:start puts the gate back)
  const tick = () => { if (warmTick()) requestAnimationFrame(tick); else console.info("[warmup] done", Object.values(warm.ms).reduce((a, b) => a + b, 0).toFixed(0), "ms"); };
  requestAnimationFrame(tick);
}
