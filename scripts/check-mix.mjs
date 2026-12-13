// Sound mix fixes (Dec 13, his ask after stage 18.2), headless, real game code:
//  - engines have more bass: your engine runs through a low-shelf boost and has a clean sine on the firing note
//    that follows the revs; passing cars get a low-shelf boost too (every engine class);
//  - vehicle sound starts at 30%: new players get 30%, an old save still on the old default (85%) moves to 30%,
//    a volume someone chose themselves is kept;
//  - footsteps are soft: no bright noise click (the old one was a 900-1500 Hz burst with a 2 ms attack),
//    a low heel thud and muffled scuffs, quieter than before, running a little louder than walking.
// Exit code 1 on any failure.   npm run check:mix
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";
import { FakeCtx, REC } from "./fake-audio.mjs";

let t = 0, fails = 0;
const m = await bootGame();
globalThis.AudioContext = FakeCtx;
const LST = [];
globalThis.addEventListener = (ev, fn) => LST.push([ev, fn]);
globalThis.removeEventListener = () => {};
const { DEFAULT_CFG, migrateCfg } = await import("../src/config.js");
const AU = await import("../src/game/37-audio.js");
const SY = await import("../src/game/audio-synth.js");
const V = m["04"], P = m["05"], K = m["06"], W = m["11"], C = m["18"], S = m["35"];
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

/* 1. vehicle volume default */
guard("volume", () => {
  if (DEFAULT_CFG.volVeh !== 0.3) fail(`vehicle volume defaults to ${DEFAULT_CFG.volVeh}`);
  const cases = [[{ ver: 3, volVeh: 0.85 }, 0.3, "an old save on the old default"], [{ ver: 3, volVeh: 0.6 }, 0.6, "a volume the player chose"],
    [{ ver: 3 }, 0.3, "a save with no vehicle volume"], [{ ver: 1, volVeh: 0.85, station: 0 }, 0.3, "a very old save"],
    [{ ver: 4, volVeh: 0.85 }, 0.85, "85% chosen after this change"], [{ ver: 3, volVeh: 0 }, 0, "vehicle sound muted"]];
  for (const [sv, want, what] of cases) { const got = migrateCfg({ ...sv }).volVeh; if (got !== want) fail(`${what}: ${got}, want ${want}`); }
  if (migrateCfg({ ver: 3, volVeh: 0.85 }).ver !== DEFAULT_CFG.ver) fail("migration doesn't end on the current version");
  const panel = readFileSync(new URL("../src/ui/AudioPanel.jsx", import.meta.url), "utf8");
  if (!/"volVeh",[^)]*0\.3\)/.test(panel)) fail("the Settings slider's default isn't 30%");
  const au = readFileSync(new URL("../src/game/37-audio.js", import.meta.url), "utf8");
  if (/vol\("volVeh", 0\.85\)/.test(au)) fail("the sound code still falls back to 85%");
  ok("vehicle sound starts at 30%; chosen volumes are kept");
});

/* 2. engine bass */
AU.stopAudio(); AU.init();
for (const [ev, fn] of LST) if (ev === "keydown") fn({ code: "KeyQ", repeat: false, shiftKey: false, target: {}, preventDefault() {} });
if (!(AU.A && AU.A.ctx)) { console.log("FAIL no audio after a key press"); process.exit(1); }
const actx = () => AU.A.ctx;
const frame = (dt = 1 / 60) => { t += dt; S.step(dt, t); actx().currentTime += dt; AU.updateAudio(dt); W.law.stars = 0; W.law.heat = 0; C.pl.hp = 100; };
guard("engine bass", () => {
  const f0 = fails;
  const E = AU.voices.engine;
  if (!E.bass || E.bass.type !== "lowshelf" || !(E.bass.gain.value >= 6) || !(E.bass.frequency.value >= 120 && E.bass.frequency.value <= 260)) fail("your engine has no low-shelf bass boost");
  if (!E.bass.out.has(E.out)) fail("the bass boost isn't on the engine's way out");
  if (!E.body.out.has(E.bass)) fail("the engine tone doesn't go through the bass boost");
  for (const s of AU.voices.ai) if (![...s.lp.out].some((n) => n.type === "lowshelf" && n.gain.value >= 5 && n.out.has(s.out))) fail("a passing car's engine has no bass boost");
  P.session.mode = "drive"; V.set_car(V.ownCar);
  K.keys.f = true;
  let worst = 0, n = 0;
  for (let i = 0; i < 360; i++) { frame(); if (i > 30) { worst = Math.max(worst, Math.abs(E.sub.frequency.value - E.f) / E.f); n++; } }
  K.keys.f = false;
  if (worst > 0.02) fail(`the bass tone drifts ${(worst * 100).toFixed(1)}% off the firing note`);
  if (!(E.f > 60)) fail("the engine never revved");
  const subG = [...E.sub.out][0].gain.value;
  if (!(subG >= 0.15 && subG <= 0.5)) fail(`the bass tone's level is ${subG}`);
  if (fails === f0) ok(`engine bass: +${E.bass.gain.value} dB low shelf at ${E.bass.frequency.value} Hz, sine on the firing note (${E.f.toFixed(0)} Hz now), passing cars +6 dB`);
});

/* 3. footsteps */
guard("footsteps", () => {
  const f0 = fails;
  // record every filter and every envelope peak a footstep makes
  const made = [];
  const ctx = new FakeCtx();
  const cBF = ctx.createBiquadFilter.bind(ctx), cG = ctx.createGain.bind(ctx), cO = ctx.createOscillator.bind(ctx);
  ctx.createBiquadFilter = () => { const f = cBF(); made.push({ kind: "filter", f }); return f; };
  ctx.createGain = () => { const g = cG(); const p = g.gain, lr = p.linearRampToValueAtTime.bind(p); p.linearRampToValueAtTime = (v, tt) => { made.push({ kind: "peak", v, atk: tt - (made.lastT ?? tt) }); return lr(v, tt); };
    const sv = p.setValueAtTime.bind(p); p.setValueAtTime = (v, tt) => { made.lastT = tt; return sv(v, tt); }; return g; };
  ctx.createOscillator = () => { const o = cO(); made.push({ kind: "osc", o }); return o; };
  const A = { ctx, noise: { white: {}, pink: {}, brown: {} } };
  const out = ctx.createGain();
  for (const run of [false, true]) {
    made.length = 0; made.lastT = undefined;
    SY.footstep(A, out, 1, run, 0);
    const peaks = made.filter((x) => x.kind === "peak").map((x) => x.v), total = peaks.reduce((a, b) => a + b, 0);
    const bright = made.filter((x) => x.kind === "filter" && x.f.type !== "lowshelf" && (x.f.type === "highpass" || x.f.frequency.value > 900));
    const fastAtk = made.filter((x) => x.kind === "peak" && x.atk < 0.004 && x.v > 0.1);
    const lowThud = made.some((x) => x.kind === "osc" && x.o.frequency.value <= 140);
    console.log(`     ${run ? "run " : "walk"}: ${peaks.length} layers, summed peak ${total.toFixed(2)}, bright layers ${bright.length}`);
    if (bright.length) fail(`${run ? "running" : "walking"} footsteps still have a bright layer (${bright.map((x) => x.f.type + " " + x.f.frequency.value.toFixed(0)).join(", ")})`);
    if (fastAtk.length) fail("a loud footstep layer still snaps on in under 4 ms");
    if (!lowThud) fail("no low heel thud");
    if (total > (run ? 0.75 : 0.47) * 0.75) fail(`footsteps are as loud as before (summed peak ${total.toFixed(2)})`);
    if (run) { if (!(total > made.walkTotal)) fail("running steps aren't louder than walking ones"); } else made.walkTotal = total;
  }
  if (fails === f0) ok("footsteps are soft: no bright click, a low heel thud, about half as loud as before");
});

if (REC.errors.length) fail(`Web Audio errors: ${REC.errors.slice(0, 3).join("; ")}`);
console.log(fails ? `\n${fails} mix check(s) failed` : "\nall mix checks passed");
process.exit(fails ? 1 : 0);
