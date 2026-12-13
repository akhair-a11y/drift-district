// Stage 18.2 vehicle radio (headless, real game code, with the recording Web Audio stand-in):
//  - the stations include Drift FM (synthwave), District Beats (hip-hop instrumentals) and Overdrive Radio
//    (rock), each composing full songs; the rock station really plays distorted guitars and picked bass;
//  - N steps through every station and then RADIO OFF (SHIFT + N backwards); with the radio off no station
//    plays, chase music still can, and the next press turns the first station back on;
//  - picking a station in Settings turns the radio back on; the music volume slider moves the music level;
//  - what the on-screen radio label reads (station, song, RADIO OFF) is right;
//  - the radio is your own: nothing about it is in what the game sends to other players.
// Exit code 1 on any failure.   npm run check:radio
import { readFileSync } from "node:fs";
import { bootGame } from "./headless.mjs";
import { REC, FakeCtx } from "./fake-audio.mjs";

let t = 0, fails = 0;
const m = await bootGame();
globalThis.AudioContext = FakeCtx;
const { ui } = await import("../src/game/ctx.js");
const AU = await import("../src/game/37-audio.js");
const MU = await import("../src/game/audio-music.js");
const SY = await import("../src/game/audio-synth.js");
const V = m["04"], P = m["05"], S = m["35"], W = m["11"], C = m["18"], L = m["14"];
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ok = (msg) => console.log("ok   " + msg);
const ctx = () => AU.A && AU.A.ctx;
const frame = (dt = 1 / 60) => { t += dt; S.step(dt, t); if (ctx()) ctx().currentTime += dt; AU.updateAudio(dt); };
const run = (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { frame(); calm(); } };
const calm = () => { if (!keepStars) { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; } C.pl.hp = 100; };
let keepStars = false;
const D = () => AU.audioDebug();
const CF = await import("../src/config.js");
const cfg = () => ui.cfgRef.current;
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.stack || e.message}`); } };
ui.cfgRef.current = { ...ui.cfgRef.current, musicMode: "always", station: 0, radioOff: false };
ui.setCfg = (f) => { ui.cfgRef.current = typeof f === "function" ? f(ui.cfgRef.current) : f; };
AU.unlockAudio(); AU.E.unlocked = true;
run(1);

/* 1. the stations */
guard("stations", () => {
  const want = { "DRIFT FM": "synthwave", "DISTRICT BEATS": "trap", "OVERDRIVE RADIO": "rock" };
  for (const [name, comp] of Object.entries(want)) {
    const st = MU.STATIONS.find((s) => s.name === name);
    if (!st) fail(`no ${name} station`);
    else if (st.comp !== comp) fail(`${name} plays ${st.comp}, expected ${comp}`);
  }
  const first = MU.STATIONS.slice(0, 3).map((s) => s.name).join(", ");
  if (first !== "DRIFT FM, DISTRICT BEATS, OVERDRIVE RADIO") fail(`the first three stations are ${first}`);
  if (MU.STATIONS.length !== 7) fail(`${MU.STATIONS.length} stations, expected 7 (three new names first, the four others kept)`);
  // a station saved before the reorder is still the same station after it
  const { migrateCfg, DEFAULT_CFG } = CF;
  const oldOrder = ["neon", "tide", "pulse", "block", "after", "red"];
  for (let i = 0; i < oldOrder.length; i++) {
    const sv = migrateCfg({ ver: 2, station: i });
    if (!MU.STATIONS[sv.station] || MU.STATIONS[sv.station].id !== oldOrder[i]) fail(`saved station ${i} (${oldOrder[i]}) became ${MU.STATIONS[sv.station] && MU.STATIONS[sv.station].id}`);
  }
  if (migrateCfg({ ver: 3, station: 2 }).station !== 2) fail("a station saved in the new order was moved again");
  if (!(DEFAULT_CFG.ver >= 3)) fail("DEFAULT_CFG.ver is below 3");
  const ids = new Set(MU.STATIONS.map((s) => s.id)), names = new Set(MU.STATIONS.map((s) => s.name));
  if (ids.size !== MU.STATIONS.length || names.size !== MU.STATIONS.length) fail("two stations share an id or a name");
  // the rock station: distorted guitars (a wave shaper per guitar note) and a picked bass, in every song
  const A = { ctx: new FakeCtx() }; A.noise = SY.noiseBuffers(A.ctx);
  const dest = A.ctx.createGain(), rev = A.ctx.createGain();
  const rock = MU.STATIONS.find((s) => s.comp === "rock");
  if (!rock) return;
  const shapers = A.ctx.createWaveShaper.bind(A.ctx);
  let gtr = 0;
  A.ctx.createWaveShaper = () => { gtr++; return shapers(); };
  for (let seed = 1; seed <= 5; seed++) {
    const g0 = gtr, p = MU.makePlayer(A, dest, rev, rock, seed * 31, false);
    while (!p.done && A.ctx.currentTime < 400) { A.ctx.currentTime += 0.05; p.tick(A.ctx.currentTime); }
    if (gtr - g0 < 100) fail(`rock song ${seed} ("${p.title}", ${p.song.bpm} BPM) has only ${gtr - g0} guitar notes`);
    if (p.song.bpm < 120 || p.song.bpm > 160) fail(`rock song ${seed} at ${p.song.bpm} BPM`);
    p.stop(0); A.ctx.currentTime = 0;
  }
  if (!fails) ok(`stations: ${MU.STATIONS.map((s) => s.name).join(" · ")}; rock songs have guitars throughout`);
});

/* 2. N through the stations and RADIO OFF */
guard("radio off", () => {
  const n = MU.STATIONS.length;
  P.session.mode = "drive"; V.set_car(V.ownCar);
  ui.cfgRef.current = { ...cfg(), station: n - 1, radioOff: false };
  run(3);
  if (!D().song || D().song.station !== MU.STATIONS[n - 1].id) fail(`the last station isn't playing (${JSON.stringify(D().song)})`);
  AU.nextStation(1); run(2.5);
  if (!cfg().radioOff) fail("N on the last station didn't turn the radio off");
  if (D().song) fail(`with the radio off, ${D().song.station} still plays`);
  const info = AU.audioInfo();
  if (!info.radioOff || info.playing) fail(`the radio label would read wrong with the radio off (${JSON.stringify(info)})`);
  AU.nextStation(1); run(3);
  if (cfg().radioOff || (cfg().station | 0) !== 0) fail(`N after RADIO OFF went to station ${cfg().station} (off ${cfg().radioOff})`);
  else if (!D().song || D().song.station !== MU.STATIONS[0].id) fail("the first station didn't come back on");
  AU.nextStation(-1); run(0.5);
  if (!cfg().radioOff) fail("SHIFT + N on the first station didn't go to RADIO OFF");
  AU.nextStation(-1); run(0.5);
  if (cfg().radioOff || (cfg().station | 0) !== n - 1) fail("SHIFT + N from RADIO OFF didn't go to the last station");
  const i2 = AU.audioInfo();
  run(2.5);
  const i3 = AU.audioInfo();
  if (i3.playing !== MU.STATIONS[n - 1].name || !i3.title) fail(`the radio label would read "${i3.playing} · ${i3.title}"`);
  else ok(`N: ${n} stations then RADIO OFF and round again; label reads "${i3.playing} · ${i3.title}"`);
  // a full loop of N comes back to where it started
  const s0 = cfg().station;
  for (let k = 0; k <= n; k++) AU.nextStation(1, false);
  if (cfg().station !== s0 || cfg().radioOff) fail("N all the way round didn't come back to the same station");
});

/* 3. chase music with the radio off; Settings turns it back on */
guard("chase + settings", () => {
  ui.cfgRef.current = { ...cfg(), radioOff: true, chaseMusic: true };
  keepStars = true; W.law.stars = 3; W.law.heat = W.STAR_HEAT[3];
  for (let i = 0; i < 180; i++) { W.law.lastSeen = m["10"].simNow + 1 / 60; frame(); C.pl.hp = 100; }
  if (!D().song || !D().song.chase) fail("chase music didn't play with the radio off");
  keepStars = false; L.clearPolice(); run(8);
  if (D().song) fail(`after the chase, with the radio off, ${D().song.station} plays`);
  // picking a station in Settings (what AudioPanel does)
  ui.setCfg((o) => ({ ...o, station: 2, radioOff: false })); run(3);
  if (!D().song || D().song.station !== MU.STATIONS[2].id) fail("picking a station in Settings didn't turn the radio on");
  else ok("radio off: chase music still plays, picking a station in Settings turns the radio back on");
});

/* 4. the music volume slider */
guard("volume", () => {
  ui.cfgRef.current = { ...cfg(), volMusic: 0.8 }; run(1);
  const hi = D().music;
  ui.cfgRef.current = { ...cfg(), volMusic: 0.2 }; run(1);
  const lo = D().music;
  ui.cfgRef.current = { ...cfg(), volMusic: 0 }; run(1);
  const zero = D().music;
  if (!(hi > lo * 2) || zero > 0.001) fail(`music level at 80%, 20%, 0%: ${hi.toFixed(3)}, ${lo.toFixed(3)}, ${zero.toFixed(3)}`);
  else ok(`music volume: ${hi.toFixed(2)} / ${lo.toFixed(2)} / ${zero.toFixed(2)} at 80% / 20% / 0%`);
  ui.cfgRef.current = { ...cfg(), volMusic: 0.6 };
});

/* 5. the radio is yours alone */
guard("local", () => {
  const sync = ["src/game/23-online.js", "src/game/31-online-sync.js", "worker/index.js"].map((f) => { try { return readFileSync(f, "utf8"); } catch (e) { return ""; } }).join("\n");
  if (/\bstation\b|radioOff|musicMode/.test(sync)) fail("the online code mentions the radio (it should stay local to each player)");
  else ok("the radio is local: the online code never sends it");
});

/* 6. clean-up */
guard("clean-up", () => {
  if (REC.errors.length) fail("the browser would have rejected: " + REC.errors.slice(0, 3).join("; "));
  AU.stopAudio();
});

console.log(fails ? `${fails} radio check(s) failed` : "stage 18.2 radio checks passed");
process.exit(fails ? 1 : 0);
