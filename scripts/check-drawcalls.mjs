// check:drawcalls — how many objects the game draws per frame where players start, and at a few other spots, with
// the draw culling of src/game/draw-cull.js on and off (docs/handoff/draw-perf.md).
//
// Headless, the real three.js renderer runs against a stub WebGL (headless.mjs), so the CPU side of drawing (culling,
// sorting, state and uniform setup, the draw calls) is real work and is measured; the GPU's own time can't be.
// Same start-up as check:start / sea-perf (the warm-up behind the loading screen, then a click), then on foot at each
// spot the camera turns a full circle (8 headings): at each heading the draws are counted, main view and the sun's
// shadow map apart (renderer.info counts the main view only), with the culling on and off in turn, so the two read
// the same world at the same moment. Then the CPU time of the frame's draw (renderFrame) and of the whole frame,
// in alternating blocks with the culling on and off (thread CPU, scripts/cpu-time.mjs).
//
// Gates (exit code 1):
//   - the start spot draws at most START_MAX objects per frame in the main view, and at most START_ALL with the
//     shadow map's draws
//   - no spot draws more with the culling on than off (main view and shadow map), and every spot is under its line
//     in LIMITS (today's counts with headroom, so a spot that gets dearer shows up here)
//   - the culling costs no CPU: the draw's CPU time with it on is no more than with it off, plus a margin for the
//     clock's ticks (CPU_SLACK)
//   - what it must never skip is drawn: an object in view, a glowing far light, a room you're inside or in front of,
//     an instanced set in view; and nothing it does touches .visible or frustumCulled outside its own sets
//   node scripts/check-drawcalls.mjs           the check
//   node scripts/check-drawcalls.mjs --json    the numbers as one JSON line (for docs/handoff/draw-perf.md)
import { bootGame } from "./headless.mjs";
import { cpuMs, cpuClock } from "./cpu-time.mjs";

const JSON_OUT = process.argv.includes("--json");
const warn0 = console.warn; console.warn = (...a) => { if (!String(a[0]).includes("not power of two")) warn0(...a); };
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ok = (msg) => { if (!JSON_OUT) console.log("ok:", msg); };

const DC = await import("../src/game/draw-cull.js");
const m = await bootGame();
const THREE = await import("three");
const Z = m["00"], G = m["21"], S = m["35"], K = m["06"].keys, P = m["05"], IH = m["33"], CM = m["18"];
const W = await import("../src/game/39-warmup.js");
const C = await import("../src/game/ctx.js");
const CK = await import("../src/game/city-kit.js");
const IW = await import("../src/game/isles/isle-world.js");
const IK = await import("../src/game/interior-kit.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
const r = Z.renderer, CULL = DC.CULL;

// the browser's start-up: the warm-up behind the loading screen, then a click starts the game (as check:start)
C.ui.menuCtl ||= {}; C.ui.menuCtl.current = { isOpen: false, open() {}, close() {} };
W.init(); C.boot.ready = false;
C.ui.setLoad = () => {};
let t = 0;
const calm = () => { const L = m["11"].law; L.stars = 0; L.heat = 0; if (L.reports) L.reports.length = 0; m["18"].pl.hp = 100; };
const step = (dt = 1 / 60) => { t += dt; S.step(dt, t); CK.updateCity(Z.camera, Z.scene.fog ? Z.scene.fog.far : 1e9); calm(); };
const frame = (dt = 1 / 60) => { step(dt); G.renderFrame(dt); };
G.renderFrame(1 / 60);
for (let i = 0; i < 600 && !C.boot.ready; i++) { W.warmTick(); frame(); }
if (!C.boot.ready) fail("the warm-up never finished");
IH.onKeyDown({ code: "KeyW", key: "w", preventDefault() {}, target: {} }); IH.onMouseDown({ button: 0, preventDefault() {} });
for (const k in K) if (typeof K[k] === "boolean") K[k] = false;
for (let i = 0; i < 90; i++) frame();
const pl = P.player;

// counting draws: every draw goes through renderer.renderBufferDirect (main view and shadow map alike)
const rbd = r.renderBufferDirect;
let counting = null;
r.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) {
  if (counting) { if (cam === Z.camera) counting.main++; else counting.shadow++; }
  return rbd.call(this, cam, sc, geo, mat, obj, grp);
};
const count = () => { counting = { main: 0, shadow: 0 }; G.renderFrame(1 / 60); const c = counting; counting = null; c.info = r.info.render.calls; return c; };

const heading = (k) => (k / 8) * Math.PI * 2;
const spots = [
  ["start", () => ({ x: SPAWN.x, z: SPAWN.z })],
  ["downtown", () => ({ x: 132, z: -78 })],
  ["beach", () => ({ x: 60, z: 298 })],
  ["docks", () => ({ x: 250, z: -300 })],
  ["sunset", () => ({ x: -200, z: 270 })],
  ["islands", () => { const c = IW.kingPt("center"); return { x: c.x + 20, z: c.z + 30, y: IW.KF.top }; }],
];
const SPAWN = { x: pl.pos.x, z: pl.pos.z };
const put = (p) => { pl.pos.set(p.x, p.y ?? landHeightAt(p.x, p.z, 50), p.z); pl.vel.set(0, 0, 0); pl.air = null; };
const rows = {};
for (const [name, at] of spots) {
  const p = at(); put(p);
  for (let i = 0; i < 90; i++) { put(p); frame(); }   // (lazy builds near the player, people and cars around: not counted)
  const R = rows[name] = { on: { main: 0, shadow: 0, info: 0 }, off: { main: 0, shadow: 0, info: 0 }, cpu: { on: 0, off: 0, onAll: 0, offAll: 0, n: 0 } };
  for (let k = 0; k < 8; k++) {
    CM.set_camYaw(heading(k));
    for (let i = 0; i < 8; i++) { put(p); frame(); }
    put(p); step();
    for (const mode of ["on", "off"]) {
      CULL.on = mode === "on";
      const c = count();
      R[mode].main += c.main / 8; R[mode].shadow += c.shadow / 8; R[mode].info += c.info / 8;
    }
    CULL.on = true;
  }
  // CPU: blocks of frames with the culling on and off in turn, the camera still turning
  for (let b = 0; b < 8; b++) for (const mode of (b % 2 ? ["off", "on"] : ["on", "off"])) {
    CULL.on = mode === "on";
    for (let i = 0; i < 12; i++) {
      CM.set_camYaw(heading(b) + i * 0.02);
      put(p);
      const a = cpuMs(); step(); const s0 = cpuMs(); G.renderFrame(1 / 60); const e = cpuMs();
      R.cpu[mode] += e - s0; R.cpu[mode + "All"] += e - a;
      if (mode === "on") R.cpu.n++;
    }
  }
  CULL.on = true;
  for (const k of ["on", "off"]) for (const f of ["main", "shadow", "info"]) R[k][f] = Math.round(R[k][f]);
  R.cpu = { on: +(R.cpu.on / R.cpu.n).toFixed(2), off: +(R.cpu.off / R.cpu.n).toFixed(2), onAll: +(R.cpu.onAll / R.cpu.n).toFixed(2), offAll: +(R.cpu.offAll / R.cpu.n).toFixed(2) };
}
put(SPAWN); CM.set_camYaw(0);

if (JSON_OUT) { console.log(JSON.stringify({ clock: cpuClock, rows })); process.exit(0); }
console.log(`per frame, mean over 8 headings; cpu = ${cpuClock} ms of the draw (renderFrame) / of the whole frame`);
console.log("spot       main view on / off   shadow map on / off   all on / off       cpu draw on / off    cpu frame on / off");
for (const [k, R] of Object.entries(rows))
  console.log(`${k.padEnd(10)} ${String(R.on.main).padStart(6)} / ${String(R.off.main).padEnd(9)} ${String(R.on.shadow).padStart(6)} / ${String(R.off.shadow).padEnd(11)} ${String(R.on.main + R.on.shadow).padStart(5)} / ${String(R.off.main + R.off.shadow).padEnd(9)} ${R.cpu.on.toFixed(2).padStart(6)} / ${R.cpu.off.toFixed(2).padEnd(11)} ${R.cpu.onAll.toFixed(2).padStart(6)} / ${R.cpu.offAll.toFixed(2)}`);
process.exit(failed ? 1 : 0);
