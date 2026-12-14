// The first seconds after starting run as smooth as steady play (owner's report Dec 14: "when you first start the
// game, for a few seconds the game is slow, laggy and glitchy").
// Plays the real start-up in headless (stub WebGL, but the real three.js renderer, so shader programs, textures and
// buffers are really created) the way the browser does it:
//  1. the loading screen is up and the game can't be started (a click and a key do nothing) until the warm-up is done;
//     the warm-up runs a few jobs per frame (up to its budget), then lets the game run a moment more (settle frames)
//     behind the loading screen, and finishes within a sane number of frames;
//  2. after the warm-up, the full-frame pass has drawn everything once: during the first 10 s of play (walking,
//     getting into the car, driving) no new shader program is built and almost no new texture or buffer is sent;
//  3. frame times (game step + render, CPU) in the first 10 s of play stay close to steady play: the same 10 s route
//     (same walk, car, drive, stop from the same spot) played again once the game has run 10 s more; the slowest frame
//     and the 95th percentile. (It used to compare against 10 s of driving somewhere else: the start spot draws about
//     twice the objects of where that drive ended, so the check measured the view, not the start-up, and failed by
//     chance on GitHub's runners after the map makeover added more to see near the start. QA, Dec 14.)
//  4. the slow loading frames don't lower the graphics resolution.
// Real GPU time can't be measured here; built shaders and uploads are what make the first seconds stutter on a GPU.
// Exit code 1 on any failure.   npm run check:start
import { bootGame } from "./headless.mjs";
const warn0 = console.warn; console.warn = (...a) => { if (!String(a[0]).includes("not power of two")) warn0(...a); };   // the stub GL is WebGL 1

const m = await bootGame();
const Z = m["00"], G = m["21"], S = m["35"], K = m["06"].keys, P = m["05"], V = m["04"], IH = m["33"];
const W = await import("../src/game/39-warmup.js");
const C = await import("../src/game/ctx.js");
const CK = await import("../src/game/city-kit.js");
const r = Z.renderer;
let bad = 0;
const fail = (msg) => { bad++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);

// put the browser's start-up back: a fresh warm-up, the gate closed
C.ui.menuCtl ||= {}; C.ui.menuCtl.current = { isOpen: false, open() {}, close() {} };
W.init(); C.boot.ready = false;
const loads = []; C.ui.setLoad = (p) => loads.push(p);
const scaleBefore = G.gfx.scale;

const progs = () => (r.info.programs ? r.info.programs.length : 0);
const mem = () => r.info.memory.textures + "/" + r.info.memory.geometries;
let t = 0;
const frame = (dt = 1 / 60) => {
  const a = performance.now();
  t += dt; S.step(dt, t); CK.updateCity(Z.camera, Z.scene.fog ? Z.scene.fog.far : 1e9); G.renderFrame(dt);
  return performance.now() - a;
};

/* ---- 1. loading ---- */
let loadFrames = 0, loadMs = 0;
G.renderFrame(1 / 60);   // the first frame drawn under the loading screen
const tryStart = () => { IH.onKeyDown({ code: "KeyW", key: "w", preventDefault() {}, target: {} }); IH.onMouseDown({ button: 0, preventDefault() {} }); };
tryStart();
if (m["06"].startedFlag) fail("a key or click started the game while it was still loading"); else ok("while loading, a click or a key doesn't start the game");
while (!C.boot.ready && loadFrames < 600) {
  const a = performance.now();
  W.warmTick();
  frame();
  loadMs += performance.now() - a; loadFrames++;
}
if (!C.boot.ready) fail(`the warm-up never finished (${loadFrames} frames)`);
else ok(`warm-up done in ${loadFrames} frames (${Math.round(loadMs)} ms of CPU here; jobs: ${Object.entries(W.warm.ms).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => k + " " + Math.round(v)).join(", ")} ms)`);
if (!(loads.length && loads[loads.length - 1] === 1 && loads.every((p, i) => i === 0 || p >= loads[i - 1]))) fail("the loading bar doesn't count up to 100%");
if (!(W.warm.settled >= 60)) fail(`the loading screen let you start after only ${W.warm.settled} frames of the game running (the first seconds of play then run slower)`); else ok(`the game ran ${W.warm.settled} frames behind the loading screen before you could start`);
if (!(W.warm.textures > 20)) fail(`only ${W.warm.textures} textures were sent ahead`);
if (G.gfx.scale < scaleBefore - 1e-6) fail(`the loading frames lowered the resolution (${scaleBefore} to ${G.gfx.scale})`); else ok("the loading frames don't lower the resolution");

/* ---- 2 + 3. the first 10 s of play ---- */
tryStart();
if (!m["06"].startedFlag) fail("after loading, a click doesn't start the game"); else ok("after loading, a click starts the game");
for (const k in K) if (typeof K[k] === "boolean") K[k] = false;
const p0 = progs(), m0 = r.info.memory.textures, g0 = r.info.memory.geometries;
const first = [];
const play = (n, f, into) => { for (let i = 0; i < n; i++) { if (f) f(i); into.push(frame()); } };
const pl = P.player, car = V.car;
const CM = m["18"];
const start = { p: pl.pos.clone(), h: pl.heading, c: car.pos.clone(), ch: car.heading, cy: CM.camYaw, cp: CM.camPitch };
const pressF = () => { IH.onKeyDown({ code: "KeyF", key: "f", preventDefault() {}, target: {}, repeat: false }); IH.onKeyUp && IH.onKeyUp({ code: "KeyF", key: "f", preventDefault() {}, target: {} }); };
// walk (2 s), walk to the car and get in (scripted: placed next to it), drive (5 s), stop (2 s)
const route = (into) => {
  play(120, () => { K.f = true; }, into); K.f = false;
  pl.pos.set(car.pos.x + 2.4, car.pos.y, car.pos.z); pl.vel.set(0, 0, 0);
  pressF();
  play(60, null, into);
  play(300, (i) => { K.f = true; K.l = i % 120 < 30; }, into); K.f = false; K.l = false;
  play(120, () => { K.b = true; }, into); K.b = false;
};
route(first);
const newProgs = progs() - p0, newTex = r.info.memory.textures - m0, newGeo = r.info.memory.geometries - g0;
const where = P.session.mode;
// steady: 10 s more play, then back to the start spot and the same route again, measured
const tmp = []; play(600, (i) => { K.f = i % 200 < 100; }, tmp); K.f = false;
if (P.session.mode !== "foot") { pressF(); for (let i = 0; i < 240 && P.session.mode !== "foot"; i++) frame(); }
car.pos.copy(start.c); car.heading = start.ch; car.vel.set(0, 0, 0); if (car.group) { car.group.position.copy(car.pos); car.group.rotation.y = car.heading; }
pl.pos.copy(start.p); pl.heading = start.h; pl.vel.set(0, 0, 0);
CM.set_camYaw(start.cy); if (start.cp != null) CM.set_camPitch(start.cp);
play(60, null, tmp);   // a second standing there, as at the start
const steady = []; route(steady);
const stat = (a) => { const v = a.slice().sort((x, y) => x - y); return { mean: v.reduce((x, y) => x + y, 0) / v.length, p95: v[Math.floor(v.length * 0.95)], max: v[v.length - 1] }; };
const F = stat(first), St = stat(steady);
console.log(`  first 10 s: mean ${F.mean.toFixed(2)} ms, 95% ${F.p95.toFixed(2)}, slowest ${F.max.toFixed(1)}   steady: mean ${St.mean.toFixed(2)}, 95% ${St.p95.toFixed(2)}, slowest ${St.max.toFixed(1)}   (ended ${where === "foot" ? "on foot" : "in the car"})`);
if (newProgs > 0) fail(`${newProgs} shader programs were built in the first 10 s of play (each is a stutter on a GPU)`); else ok("no shader is built in the first 10 s of play");
if (newTex > 4) fail(`${newTex} textures were first sent in the first 10 s of play`); else ok(`textures first sent in the first 10 s: ${newTex}`);
if (newGeo > 40) fail(`${newGeo} buffers were first sent in the first 10 s of play`); else ok(`buffers first sent in the first 10 s: ${newGeo}`);
if (F.p95 > St.p95 * 1.6 + 1.5) fail(`the first 10 s run slower than steady play (95% ${F.p95.toFixed(2)} vs ${St.p95.toFixed(2)} ms)`);
else if (F.max > Math.max(St.max * 2.5, St.p95 * 4, 20)) fail(`a frame in the first 10 s took ${F.max.toFixed(1)} ms (steady slowest ${St.max.toFixed(1)})`);
else ok("the first 10 s of play run as smooth as steady play");

console.log(bad ? `\n${bad} problem(s)` : "\nall start-up checks passed");
process.exit(bad ? 1 : 0);
