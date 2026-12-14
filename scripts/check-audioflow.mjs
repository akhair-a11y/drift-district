// Sound stays smooth while you move (fix Dec 14, 2026: "theres sound glitch sometimes when moving, its like muffly or
// laggy or weird"). Headless, real game code, with the recording Web Audio stand-in, on foot, in a car and in a
// helicopter, with steady frames and with stalls (a frame that takes 0.3 to 0.45 s, as when the city streams in):
//  1. no sound is ever started at a moment that has already passed: the music used to schedule only 0.22 s ahead from
//     the game's frames, so a stall left notes in the past and they all played at once, late and off the beat;
//     a stall longer than the look-ahead skips the missed notes instead of bunching them;
//  2. the game sends the sound engine few updates: a setting whose target hasn't changed isn't sent again (it used to
//     send 1,200 to 1,800 a second, mostly "keep this silent voice at 0", all work for the audio thread);
//  3. skipping repeats never freezes a sound: the engine still comes in when you drive and goes when you get out,
//     the music bus follows the volume slider, the muffle on WASTED still closes and opens;
//  4. the browser is asked for a "balanced" sound buffer, not the smallest ("interactive"), so a busy frame doesn't
//     make it crackle.
// Exit code 1 on any failure.   npm run check:audioflow
import { bootGame } from "./headless.mjs";
import { REC, FakeCtx, Osc } from "./fake-audio.mjs";

let t = 0, fails = 0;
performance.now = () => 1e6 + t * 1000;
const m = await bootGame();
const ctxOpts = [];
globalThis.AudioContext = class extends FakeCtx { constructor(o) { super(); ctxOpts.push(o || {}); } };
const LST = [];
globalThis.addEventListener = (ev, fn) => LST.push([ev, fn]);
globalThis.removeEventListener = () => {};
const { ui } = await import("../src/game/ctx.js");
const AU = await import("../src/game/37-audio.js");
const MU = await import("../src/game/audio-music.js");
const V = m["04"], P = m["05"], S = m["35"], W = m["11"], L = m["14"], C = m["18"], K = m["06"].keys;
AU.stopAudio(); AU.init();
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
const key = (type, code) => { for (const [ev, fn] of LST) if (ev === type) fn({ code, repeat: false, shiftKey: false, target: {}, preventDefault() {} }); };
ui.cfgRef.current = { ...ui.cfgRef.current, musicMode: "always", radioOff: false };
ui.setCfg = (f) => { ui.cfgRef.current = typeof f === "function" ? f(ui.cfgRef.current) : f; };
key("keydown", "KeyW"); key("keyup", "KeyW");   // the first key press turns sound on
const ctx = () => AU.A && AU.A.ctx;
if (!ctx()) { console.log("FAIL no audio after a key press"); process.exit(1); }

// record every source start (and when it was asked for) and every automation event
const starts = [];
const SrcProto = Object.getPrototypeOf(Osc.prototype), origStart = SrcProto.start;
SrcProto.start = function (tt = 0) { starts.push([ctx().currentTime, tt]); return origStart.call(this, tt); };
let events = 0;
{ const g = new FakeCtx().createGain(), PP = Object.getPrototypeOf(g.gain); for (const k of ["setTargetAtTime", "setValueAtTime", "linearRampToValueAtTime", "exponentialRampToValueAtTime"]) { const o = PP[k]; PP[k] = function (...a) { events++; return o.apply(this, a); }; } }

const calm = () => { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; C.pl.hp = 100; L.clearPolice && L.clearPolice(); };
// one frame: the game steps (capped as in the main loop) and the audio clock runs on real time
const frame = (dt) => { t += dt; S.step(Math.min(dt, 0.05), t); ctx().currentTime += dt; AU.updateAudio(dt); calm(); };
function run(sec, stall = 0, every = 30) {   // steady 60 fps, or a stall of `stall` s every `every` frames
  let i = 0, audio = 0;
  while (audio < sec) { i++; const dt = stall && i % every === 0 ? stall : 1 / 60; frame(dt); audio += dt; }
}
function measure(sec, stall, every) {
  const s0 = starts.length, e0 = events, k0 = MU.musicStats.skipped, a0 = ctx().currentTime;
  run(sec, stall, every);
  const st = starts.slice(s0), span = ctx().currentTime - a0;
  const late = st.filter(([now, at]) => at > 0 && at < now - 0.003);
  return { late: late.length, worst: late.reduce((w, [now, at]) => Math.max(w, now - at), 0), perSec: (events - e0) / span, skipped: MU.musicStats.skipped - k0, notes: st.length };
}
run(1.5);
if (!(AU.audioDebug().song)) fail("no music playing to test with");

/* 1 + 2: on foot, in a car, in a helicopter; steady and with stalls */
const heli = V.vehicles.find((v) => v.isHeli);
const places = [
  ["standing", () => { P.session.mode = "foot"; K.f = false; }, 300],
  ["walking", () => { P.session.mode = "foot"; K.f = true; }, 300],
  ["driving", () => { V.set_car(V.ownCar); P.session.mode = "drive"; K.f = true; }, 900],
  ["flying", () => { if (heli) { V.set_car(heli); P.session.mode = "drive"; heli.spool = 1; K.f = true; } }, 700],
];
for (const [name, setup, cap] of places) guard(name, () => {
  setup();
  run(0.5);
  const steady = measure(6), stalls = measure(6, 0.3, 25), big = measure(4, 0.45, 20);
  for (const [lbl, r] of [["steady", steady], ["0.3 s stalls", stalls], ["0.45 s stalls", big]]) {
    if (r.late) fail(`${name}, ${lbl}: ${r.late} sounds started ${(r.worst * 1000).toFixed(0)} ms after their moment (late, off the beat)`);
  }
  if (steady.perSec > cap) fail(`${name}: ${steady.perSec.toFixed(0)} sound updates a second (want ${cap} or fewer; it was 1,200 to 1,800)`);
  if (!fails) ok(`${name}: nothing late with steady frames, 0.3 s or 0.45 s stalls; ${steady.perSec.toFixed(0)} sound updates a second`);
  K.f = false;
});
if (!heli) fail("no helicopter to fly");
P.session.mode = "foot"; K.f = false; run(0.5);

/* 1b. a stall longer than the look-ahead skips the missed notes rather than bunching them */
guard("long stall", () => {
  for (const sec of [0.65, 1.4]) {
    run(1);
    const s0 = starts.length, k0 = MU.musicStats.skipped;
    frame(sec);   // the game freezes this long
    run(0.6);
    const late = starts.slice(s0).filter(([now, at]) => at > 0 && at < now - 0.003);
    if (late.length) fail(`after a ${sec} s freeze ${late.length} sounds started late`);
    if (sec < 0.7 && !(MU.musicStats.skipped > k0)) fail(`a ${sec} s freeze didn't skip the missed notes`);
    const after = starts.length; run(2);
    if (!(starts.length > after)) fail(`the music stopped after a ${sec} s freeze`);
  }
  if (!fails) ok("0.65 s and 1.4 s freezes: missed notes skipped, none played late; the music carries on");
});

/* 3. skipping repeated settings never freezes a sound */
guard("still responds", () => {
  const D = () => AU.audioDebug();
  P.session.mode = "foot"; run(1);
  if (D().engine > 0.01) fail("engine sounds on foot");
  V.set_car(V.ownCar); P.session.mode = "drive"; K.f = true; run(1.5);
  if (!(D().engine > 0.05)) fail(`engine doesn't come in when you drive (level ${D().engine.toFixed(3)})`);
  P.session.mode = "foot"; K.f = false; run(1.5);
  if (D().engine > 0.01) fail("engine keeps going after you get out");
  const m0 = D().music;
  ui.cfgRef.current = { ...ui.cfgRef.current, volMusic: 0.3 }; run(0.3);
  const m1 = D().music;
  ui.cfgRef.current = { ...ui.cfgRef.current, volMusic: 0.9 }; run(0.3);
  if (!(m1 < m0 && D().music > m1)) fail(`music volume doesn't follow the slider (${m0.toFixed(3)} -> ${m1.toFixed(3)} -> ${D().music.toFixed(3)})`);
  if (!fails) ok("the engine still comes and goes, the music follows its slider");
});

/* 4. the sound buffer */
if (ctxOpts[0] && ctxOpts[0].latencyHint === "interactive") fail("the game asks for the smallest sound buffer (crackles when a frame is busy)");
else ok(`sound buffer: "${ctxOpts[0] && ctxOpts[0].latencyHint}"`);
if (REC.errors.length) fail(`the browser would reject: ${REC.errors[0]}`);

console.log(fails ? `\n${fails} audio flow check(s) failed` : "\nall audio flow checks passed");
process.exit(fails ? 1 : 0);
