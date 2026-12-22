// Mainland frame time, headless (online plan 41.1, the bigger sea): the baseline before the sea grew and the
// comparison after. The real game modules run with the stub WebGL of headless.mjs (the real three.js renderer, so
// culling, sorting and draw submission are real CPU work; the GPU's own time can't be measured here). The same seed
// as every check (headless.mjs, HEADLESS_SEED 1 unless set) and the same start-up as check:start (the warm-up, then
// the walk / get in the car / drive / stop route from the start spot), then fixed drives on the mainland:
//   start route (10 s), Downtown grid, Shoreline Drive along the beach front, the docks, Sunset Heights, and a slow
//   pan from the beach promenade looking out to sea (the view the bigger sea could make dearer);
// each frame = game step + city chunk update + renderFrame, timed with performance.now().
// Prints the median and 95th percentile frame time per route and over all of them, and the draw calls per frame.
//   node scripts/sea-perf.mjs            one run (about a minute)
//   node scripts/sea-perf.mjs --json     the totals as one JSON line (for scripts)
// 41.12 (the stage gate's frame check): the frame's CPU time is read too (scripts/cpu-time.mjs: this thread's work
// only, so other programs on the machine don't count; docs/handoff/flaky-checks.md), summed over each route (the
// clock ticks in 1-4 ms steps, so per route, not per frame): "cpu" = mean CPU ms per frame.
//   --islands off    the baseline: the islands never built (isle-world.js ISLE.BUILD below zero), as before 41.2
//   --islands on     (the default) the islands as they are: built near, far shapes in the haze
//   --busy           with the islands on, two more scenes: on Kingfisher's plateau at night with its ten guards and
//                    searchlights out ("island"), then their alarm (every guard fighting, the boats and the helicopter:
//                    "alarm"); not part of the mainland total
//   node scripts/sea-perf.mjs --pairs 3 --json   interleaved runs (off, on, off, on...) in child processes, the medians
import { bootGame } from "./headless.mjs";
import { cpuMs, cpuClock } from "./cpu-time.mjs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
if (argv.includes("--pairs")) {   // the comparison: islands off / on, interleaved (the machine's speed drifts over minutes)
  const n = Math.max(1, Number(arg("--pairs", 3)) || 3), me = fileURLToPath(import.meta.url), runs = { off: [], on: [] };
  for (let i = 0; i < n; i++) for (const mode of ["off", "on"]) {
    const r = spawnSync(process.execPath, [me, "--json", "--islands", mode, ...(mode === "on" && argv.includes("--busy") ? ["--busy"] : [])], { encoding: "utf8", maxBuffer: 1 << 24 });
    const line = (r.stdout || "").trim().split("\n").filter((l) => l.startsWith("{")).pop();
    if (!line) { console.error(r.stdout, r.stderr); process.exit(1); }
    runs[mode].push(JSON.parse(line));
    if (!argv.includes("--json")) console.log(`run ${i + 1} islands ${mode}: cpu ${runs[mode].at(-1).total.cpu} ms/frame, median ${runs[mode].at(-1).total.med} ms, p95 ${runs[mode].at(-1).total.p95} ms, draw calls ${runs[mode].at(-1).total.calls}`);
  }
  const mid = (a) => { const v = a.slice().sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; };
  const sum = (L) => ({ cpu: mid(L.map((r) => r.total.cpu)), med: mid(L.map((r) => r.total.med)), p95: mid(L.map((r) => r.total.p95)), calls: mid(L.map((r) => r.total.calls)),
    routes: Object.fromEntries(Object.keys(L[0].routes).map((k) => [k, { cpu: mid(L.map((r) => r.routes[k].cpu)), med: mid(L.map((r) => r.routes[k].med)), calls: mid(L.map((r) => r.routes[k].calls)) }])) });
  const out = { clock: runs.on[0].clock, pairs: n, off: sum(runs.off), on: sum(runs.on), runs };
  out.cpuChange = +(((out.on.cpu - out.off.cpu) / out.off.cpu) * 100).toFixed(1);
  if (argv.includes("--json")) console.log(JSON.stringify(out));
  else {
    console.log(`\nislands off (median of ${n}): cpu ${out.off.cpu} ms/frame, median ${out.off.med} ms, p95 ${out.off.p95} ms, draw calls ${out.off.calls}`);
    console.log(`islands on  (median of ${n}): cpu ${out.on.cpu} ms/frame, median ${out.on.med} ms, p95 ${out.on.p95} ms, draw calls ${out.on.calls} (cpu ${out.cpuChange >= 0 ? "+" : ""}${out.cpuChange}%)`);
    for (const [k, v] of Object.entries(out.on.routes)) console.log(`  ${k.padEnd(11)} off cpu ${out.off.routes[k] ? out.off.routes[k].cpu : "-"}  on cpu ${v.cpu}  draw calls ${out.off.routes[k] ? out.off.routes[k].calls : "-"} -> ${v.calls}`);
  }
  process.exit(0);
}
const warn0 = console.warn; console.warn = (...a) => { if (!String(a[0]).includes("not power of two")) warn0(...a); };

const m = await bootGame();
const Z = m["00"], G = m["21"], S = m["35"], K = m["06"].keys, P = m["05"], V = m["04"], IH = m["33"];
const W = await import("../src/game/39-warmup.js");
const C = await import("../src/game/ctx.js");
const CK = await import("../src/game/city-kit.js");
const r = Z.renderer;
const JSON_OUT = process.argv.includes("--json");
const ISLANDS = arg("--islands", "on") !== "off", BUSY = ISLANDS && argv.includes("--busy");
const IW = await import("../src/game/isles/isle-world.js");
if (!ISLANDS) IW.ISLE.BUILD = -1e9;   // (the baseline: no island is ever built, as before 41.2)

// the browser's start-up: the warm-up behind the loading screen, then a click starts the game (as check:start)
C.ui.menuCtl ||= {}; C.ui.menuCtl.current = { isOpen: false, open() {}, close() {} };
W.init(); C.boot.ready = false;
C.ui.setLoad = () => {};
let t = 0, calls = 0, cpuLast = 0;
const calm = () => { const L = m["11"].law; L.stars = 0; L.heat = 0; if (L.reports) L.reports.length = 0; m["18"].pl.hp = 100; };
const frame = (dt = 1 / 60) => {
  const a = performance.now(), c0 = cpuMs();
  t += dt; S.step(dt, t); CK.updateCity(Z.camera, Z.scene.fog ? Z.scene.fog.far : 1e9); G.renderFrame(dt);
  const ms = performance.now() - a;
  cpuLast = cpuMs() - c0;
  calls = r.info.render ? r.info.render.calls : 0;
  calm();
  return ms;
};
G.renderFrame(1 / 60);
for (let i = 0; i < 600 && !C.boot.ready; i++) { W.warmTick(); frame(); }
IH.onKeyDown({ code: "KeyW", key: "w", preventDefault() {}, target: {} }); IH.onMouseDown({ button: 0, preventDefault() {} });
for (const k in K) if (typeof K[k] === "boolean") K[k] = false;
const keysOff = () => { for (const k in K) if (typeof K[k] === "boolean") K[k] = false; };

const pl = P.player, car = V.car;
const pressF = () => { IH.onKeyDown({ code: "KeyF", key: "f", preventDefault() {}, target: {}, repeat: false }); IH.onKeyUp && IH.onKeyUp({ code: "KeyF", key: "f", preventDefault() {}, target: {} }); };
const routes = {};
const play = (name, n, f) => { const into = (routes[name] ||= { ms: [], calls: [], cpu: 0 }); for (let i = 0; i < n; i++) { if (f) f(i); into.ms.push(frame()); into.cpu += cpuLast; into.calls.push(calls); } };
const { landHeightAt } = await import("../src/game/02-city-build.js");
// a straight drive from x0, z0 heading h (radians, 0 = +z = south) for n frames, steering a little
const drive = (name, x, z, h, n = 300) => {
  if (P.session.mode !== "drive") { pl.pos.set(car.pos.x + 2.4, car.pos.y, car.pos.z); pl.vel.set(0, 0, 0); pressF(); for (let i = 0; i < 90 && P.session.mode !== "drive"; i++) frame(); }
  const y = landHeightAt(x, z, 50);
  car.pos.set(x, y, z); car.lastGH = y; car.vy = 0; car.airborne = false; car.flooded = false; car.wreck = false; car.health = 100;
  car.heading = h; car.vel.set(0, 0, 0); car.steer = 0; if (car.group) { car.group.position.copy(car.pos); car.group.rotation.y = h; }
  for (let i = 0; i < 30; i++) frame();   // settle (not timed)
  play(name, n, (i) => { K.f = i < n - 90; K.b = i >= n - 90; K.l = i % 150 < 12; });
  keysOff();
};

// 1. the start route (check:start's): walk 2 s, get in the car, drive 5 s, stop 2 s
const start = { p: pl.pos.clone(), h: pl.heading };
play("start", 120, () => { K.f = true; }); K.f = false;
pl.pos.set(car.pos.x + 2.4, car.pos.y, car.pos.z); pl.vel.set(0, 0, 0); pressF();
play("start", 60);
play("start", 300, (i) => { K.f = true; K.l = i % 120 < 30; }); keysOff();
play("start", 120, () => { K.b = true; }); keysOff();
// 2. fixed drives on the mainland (world-plan.js: x east, z south)
drive("downtown", 40, -150, Math.PI);          // up Meridian through the Downtown grid, northbound
drive("beachfront", 160, 264, -Math.PI / 2);   // Shoreline Drive along the beach, westbound
drive("docks", 250, -300, Math.PI);            // the docks street, northbound
drive("sunset", -200, 270, -Math.PI / 2);      // Shoreline Drive in Sunset Heights / Lantern Point, westbound
// 3. on foot on the promenade, the camera panning out to sea and back (the open-sea view)
if (P.session.mode === "drive") { pressF(); for (let i = 0; i < 120 && P.session.mode !== "foot"; i++) frame(); }
pl.pos.set(60, landHeightAt(60, 298, 50), 298); pl.vel.set(0, 0, 0); pl.heading = 0;
for (let i = 0; i < 30; i++) frame();
const CM = m["18"];
play("seaview", 300, (i) => { CM.set_camYaw && CM.set_camYaw(Math.PI + Math.sin(i / 300 * Math.PI * 2) * 1.4); });
// 4. (--busy) the busiest island scene: on Kingfisher's plateau at night, its guards and searchlights out, then their alarm
const busy = {};
if (BUSY) {
  const TW = await import("../src/game/03-time-weather.js"), GLv = await import("../src/game/isles/guard-live.js");
  TW.set_tod && TW.set_tod(22);
  const c = IW.kingPt("center"), at = { x: c.x + 20, z: c.z + 30 };
  const put = () => { pl.pos.set(at.x, IW.KF.top, at.z); pl.vel.set(0, 0, 0); pl.air = null; };
  put(); for (let i = 0; i < 90; i++) { put(); frame(); }   // (the island built near, the guards out: not timed)
  const all0 = Object.keys(routes);
  play("island", 300, (i) => { put(); CM.set_camYaw && CM.set_camYaw(Math.sin(i / 300 * Math.PI * 2) * 2.4); });
  const FR = GLv.freeRoamWatch();
  busy.guards = FR.W ? FR.W.living() : 0;
  if (FR.W) FR.W.forceAlarm();
  for (let i = 0; i < 60; i++) { put(); frame(); }
  play("alarm", 300, (i) => { put(); CM.set_camYaw && CM.set_camYaw(Math.sin(i / 300 * Math.PI * 2) * 2.4); });
  const R = GLv.isleResponse();
  busy.alarm = { boats: R.boats ? R.boats.length : 0, heli: !!R.heli, guards: FR.W ? FR.W.living() : 0 };
  busy.mainland = all0;
}
pl.pos.copy(start.p); pl.heading = start.h;

const stat = (a) => { const v = a.slice().sort((x, y) => x - y); return { med: v[Math.floor(v.length / 2)], p95: v[Math.floor(v.length * 0.95)], n: v.length }; };
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const all = { ms: [], calls: [], cpu: 0 };
const rows = {};
for (const [k, R] of Object.entries(routes)) {
  const s = stat(R.ms); rows[k] = { med: +s.med.toFixed(3), p95: +s.p95.toFixed(3), cpu: +(R.cpu / s.n).toFixed(3), calls: Math.round(avg(R.calls)), frames: s.n };
  if (k === "island" || k === "alarm") continue;   // (the busy island scenes: not the mainland's total)
  all.ms.push(...R.ms); all.calls.push(...R.calls); all.cpu += R.cpu;
}
const A = stat(all.ms);
const total = { med: +A.med.toFixed(3), p95: +A.p95.toFixed(3), cpu: +(all.cpu / A.n).toFixed(3), calls: Math.round(avg(all.calls)), frames: A.n };
if (JSON_OUT) console.log(JSON.stringify({ islands: ISLANDS, clock: cpuClock, total, routes: rows, busy }));
else {
  console.log(`islands ${ISLANDS ? "on" : "off"}; cpu = mean ${cpuClock} ms per frame`);
  for (const [k, v] of Object.entries(rows)) console.log(`${k.padEnd(11)} cpu ${v.cpu.toFixed(2)} ms  median ${v.med.toFixed(2)} ms  p95 ${v.p95.toFixed(2)} ms  draw calls ${v.calls}  (${v.frames} frames)`);
  console.log(`${"MAINLAND".padEnd(11)} cpu ${total.cpu.toFixed(2)} ms  median ${total.med.toFixed(2)} ms  p95 ${total.p95.toFixed(2)} ms  draw calls ${total.calls}  (${total.frames} frames)`);
  if (BUSY) console.log("busy island:", JSON.stringify(busy));
}
process.exit(0);
