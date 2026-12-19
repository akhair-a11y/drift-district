// FPS and ping counter on the HUD (his ask, Dec 14), headless with a fake wall clock:
//  - on by default, a pill at the top of the top-right stack; Settings turns it off;
//  - FPS reads the real frame rate (60, 40, 22) in green / amber / red, from wall time, not the game's dt;
//  - smoothed: jittery frame times give a steady number, and the text changes at most 4 times a second;
//  - offline: no ping; online: a ping every 2 s through the game server's ping / pong, the round trip shown in ms
//    (green / amber / red), "—" when the server stops answering, gone again after leaving;
//  - the game server answers pings, the pill is in the React HUD and the setting is in Camera & HUD;
//  - cost per frame.
// Exit code 1 on any failure.   npm run check:perf
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";

let wall = 0, fails = 0;
performance.now = () => 1e6 + wall * 1000;
const m = await bootGame();
const { ui } = await import("../src/game/ctx.js");
const PH = await import("../src/game/perf-hud.js");
const HD = await import("../src/game/hud-dom.js");
const ON = await import("../src/game/23-online.js");
const SC = await import("../src/game/00-scene.js");
const S = m["35"];
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };

let writes = 0;
const pill = { style: {}, _h: "", get innerHTML() { return this._h; }, set innerHTML(v) { writes++; this._h = v; } };
ui.perfRef = { current: pill };
const txt = () => pill._h.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const colOf = (word) => { const mm = pill._h.match(new RegExp(`color:([^"]+)">${word}<`)); return mm && mm[1]; };
const num = () => +(txt().match(/^(\d+)/) || [0, -1])[1];
// game frames: the sim steps 1/60 s, while the wall clock moves by `w` (the real frame time)
let t = 0;
const frame = (w = 1 / 60) => { wall += w; t += 1 / 60; S.step(1 / 60, t); };
const run = (sec, w = 1 / 60) => { for (let i = 0; i < Math.round(sec / w); i++) frame(w); };

run(1);

guard("default", () => {
  if (ui.cfgRef.current.perfHud !== true) fail("FPS & ping isn't on by default");
  if (pill.style.display !== "block") fail(`the pill is hidden by default (display ${pill.style.display})`);
  else ok("on by default");
});

guard("fps", () => {
  const read = [];
  for (const [w, want, col] of [[1 / 60, 60, HD.HC.good], [1 / 40, 40, HD.HC.warn], [1 / 22, 22, HD.HC.bad]]) {
    run(2, w);
    const f = num();
    read.push(f);
    if (Math.abs(f - want) > 1) fail(`at ${want} fps the counter reads ${f} (${txt()})`);
    else if (colOf(f) !== col) fail(`${want} fps is coloured ${colOf(f)}, expected ${col}`);
  }
  if (/MS/.test(txt())) fail("a ping shows while offline");
  if (!fails) ok(`FPS reads ${read.join(", ")} at 60, 40, 22 fps (green, amber, red); no ping offline: "${txt()}"`);
});

guard("smooth", () => {
  run(1.5);
  const seen = []; writes = 0;
  for (let i = 0; i < 180; i++) { frame(i % 2 ? 1 / 45 : 1 / 90); seen.push(num()); }   // frame times jumping 11 <-> 22 ms
  const lo = Math.min(...seen), hi = Math.max(...seen), sec = 90 * (1 / 45 + 1 / 90);
  if (hi - lo > 4) fail(`jittery frames make the number jump ${lo} to ${hi}`);
  if (writes > Math.ceil(sec * 4) + 1) fail(`the pill was rewritten ${writes} times in ${sec.toFixed(1)} s (at most 4 a second)`);
  if (!fails) ok(`frame times jumping 11 <-> 22 ms: reads ${lo} to ${hi}; ${writes} rewrites in ${sec.toFixed(1)} s`);
});

guard("ping", () => {
  const sent = [];
  const net = SC.net, keep = { ws: net.ws, state: net.state };
  net.ws = { readyState: 1, send: (s) => sent.push(JSON.parse(s)) };
  net.state = "on";
  const step = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { wall += 1 / 60; PH.stepPerfHud(); } };
  // wait for the next ping to go out, then answer it `ms` later
  const nextPing = () => { const n = sent.length; for (let i = 0; i < 400 && sent.length === n; i++) { wall += 1 / 60; PH.stepPerfHud(); } return sent[sent.length - 1]; };
  const answer = (ms, p = nextPing()) => { wall += ms / 1000; PH.stepPerfHud(); ON.netMsg({ t: "pong", c: p.c }); };
  try {
    wall += 1 / 60; PH.stepPerfHud();
    const first = sent[sent.length - 1];
    if (sent.filter((x) => x.t === "ping").length !== 1) fail(`going online sent ${sent.length} pings at once, expected 1`);
    answer(45, first); step(0.3);
    const p1 = txt();
    if (!/\b45 MS/.test(p1) || colOf(45) !== HD.HC.good) fail(`a 45 ms round trip reads "${p1}" (${colOf(45)})`);
    step(10);
    const n10 = sent.filter((x) => x.t === "ping").length;
    if (n10 < 5 || n10 > 7) fail(`${n10} pings in about 10 s, expected one every 2 s`);
    for (let i = 0; i < 6; i++) answer(120);
    step(0.3);
    const p2 = +(txt().match(/(\d+) MS/) || [0, -1])[1];
    if (Math.abs(p2 - 120) > 6 || colOf(p2) !== HD.HC.warn) fail(`steady 120 ms reads ${p2} (${colOf(p2)})`);
    for (let i = 0; i < 6; i++) answer(250);
    step(0.3);
    const p3 = +(txt().match(/(\d+) MS/) || [0, -1])[1];
    if (Math.abs(p3 - 250) > 10 || colOf(p3) !== HD.HC.bad) fail(`steady 250 ms reads ${p3} (${colOf(p3)})`);
    step(9);   // the server stops answering
    if (!/— MS/.test(txt())) fail(`no answers for 9 s and the pill reads "${txt()}"`);
    if (!fails) ok(`online: "${p1}", one ping per 2 s (${n10} in 10 s), 120 ms amber (${p2}), 250 ms red (${p3}), no answer "${txt()}"`);
  } finally { net.ws = keep.ws; net.state = keep.state; }
  step(0.5);
  if (/MS/.test(txt())) fail(`after leaving the ping still shows: "${txt()}"`);
  else ok(`after leaving: "${txt()}"`);
});

guard("toggle", () => {
  ui.cfgRef.current = { ...ui.cfgRef.current, perfHud: false }; run(0.3);
  if (pill.style.display !== "none") fail("turning FPS & ping off doesn't hide it");
  ui.cfgRef.current = { ...ui.cfgRef.current, perfHud: true }; run(0.5);
  if (pill.style.display !== "block" || !/FPS/.test(txt())) fail("turning it back on doesn't show it");
  if (!fails) ok("the setting hides and shows it");
});

guard("wiring", () => {
  const wk = readFileSync(new URL("../worker/index.js", import.meta.url), "utf8");
  if (!/t === "ping"\) ws\.send\(JSON\.stringify\(\{ t: "pong", c: m\.c \}\)\)/.test(wk)) fail("the game server no longer answers pings");
  const app = readFileSync(new URL("../src/DriftDistrict.jsx", import.meta.url), "utf8");
  if (!/ref=\{perfRef\}/.test(app)) fail("the pill isn't in the HUD");
  const menu = readFileSync(new URL("../src/ui/SettingsMenu.jsx", import.meta.url), "utf8");
  if (!/k="perfHud"/.test(menu)) fail("the setting isn't in Settings");
  if (!fails) ok("the game server answers pings; the pill is in the HUD; the toggle is in Camera & HUD");
});

guard("F3 diagnostics", () => {
  if (PH.detail || /triangles/.test(txt())) fail("details visible by default");
  ui.menuCtl.current = { isOpen: false };
  const key = (repeat = false) => m["33"].onKeyDown({ code: "F3", key: "F3", repeat, preventDefault() {} });
  ui.cfgRef.current.perfHud = false;
  key(); key(true);
  if (!PH.detail) throw Error("F3 toggle or repeat");
  const info = { autoReset: true, render: { calls: 0, triangles: 0 },
    reset() { this.render.calls = this.render.triangles = 0; } };
  const draw = () => {
    for (let pass = 0; pass < 3; pass++) {
      if (info.autoReset) info.reset();
      info.render.calls += 2;
      info.render.triangles += 10;
    }
    wall += .002;
  };
  writes = 0;
  for (let i = 0; i < 51; i++) {
    PH.startFrame();
    S.step(.02, t += .02);
    PH.submitFrame(info, draw, .02);
    wall += .018;
  }
  if (writes > 5 || !info.autoReset || PH.detail.frames !== 50) fail("refresh rate, frame count or renderer reset");
  if (pill.style.display !== "block" || !txt().includes("50 avg FPS") || !txt().includes("6 calls · 30 triangles") ||
      !txt().includes("draw 2.0") || /undefined|NaN/.test(txt())) fail("detail text " + txt());
  wall += 3;
  PH.startFrame();
  if (PH.detail.frames !== 50) fail("tab suspension included");
  try { PH.submitFrame(info, () => { throw Error("test"); }, 0); } catch {}
  if (!info.autoReset) fail("render error leaked state");
  key(); frame();
  if (PH.detail || pill.style.display !== "none") fail("F3 did not restore setting");
  ui.cfgRef.current.perfHud = true;
  frame();
  if (/triangles/.test(txt())) fail("stale details after closing");
  if (!fails) ok("F3, timing, render passes, hidden setting and cleanup");
});

guard("cost", () => {
  const real = globalThis.process.hrtime.bigint;
  const N = 20000, t0 = real();
  for (let i = 0; i < N; i++) { wall += 1 / 60; PH.stepPerfHud(); }
  const us = Number(real() - t0) / 1000 / N;
  if (us > 20) fail(`${us.toFixed(2)} µs per frame`);
  else ok(`${us.toFixed(2)} µs per frame`);
});

console.log(fails ? `perf hud: ${fails} problem(s)` : "perf hud: all good");
process.exit(fails ? 1 : 0);
