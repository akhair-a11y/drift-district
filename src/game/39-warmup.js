// warm-up: do the slow first-time work while the start screen is up, so the game never stalls
// the first time you get into a car or drive near the raceway.
//
// Three things used to run the first time they were needed, mid-game:
//  - seat fitting (seat-fit.js): ray-casts a few thousand probe points per vehicle design the first time
//    someone sits in one (60-80 ms per design);
//  - the raceway (27-race-track.js buildTrack): built the first time you drove within 30 m of Race HQ (300-400 ms);
//  - shader programs: compiled by the GPU driver the first time a material is drawn (can be 50-300 ms each).
// Here each runs once, one job per animation frame, right after start-up. warmupAll() runs them all at once
// (scripts/check-entry.mjs uses it, then checks that getting into each vehicle is quick).
import { camera, renderer, scene } from "./00-scene.js";
import { buildEmergency, buildFromTraffic, disposeVehicle, vehicles } from "./04-vehicles.js";
import { TTYPES } from "./07-traffic.js";
import { buildPolice } from "./12-police.js";
import { buildTrack } from "./27-race-track.js";
import { doorSeat } from "./seat-fit.js";

// state owned by this file
export let warm = { jobs: [], done: false, ms: {} };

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
  jobs.push(["shaders", compileAll]);
  return jobs;
}
function runOne() {
  const job = warm.jobs.shift();
  if (!job) { warm.done = true; return false; }
  const t0 = performance.now();
  try { job[1](); } catch (e) { console.warn(`[warmup] ${job[0]} failed:`, e); }
  warm.ms[job[0]] = performance.now() - t0;
  if (!warm.jobs.length) warm.done = true;
  return true;
}
// everything at once (tests)
export function warmupAll() { while (runOne()); }

export function init() {
  warm = { jobs: makeJobs(), done: false, ms: {} };
  if (typeof requestAnimationFrame !== "function") return;
  const tick = () => { if (runOne()) requestAnimationFrame(tick); else console.info("[warmup] done", Object.values(warm.ms).reduce((a, b) => a + b, 0).toFixed(0), "ms"); };
  requestAnimationFrame(tick);
}
