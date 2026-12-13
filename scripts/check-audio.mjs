// Sound and music (headless, real game code, with a recording stand-in for the browser's Web Audio):
//  - no sound before your first click or key; then a fixed set of looping voices that never grows
//    (no doubled engines, sirens or rain, whatever you do);
//  - engine revs and gears follow the car, tyres squeal in a slide, and every loop falls silent when you
//    get out, switch vehicles, respawn, pause in the menu, or the thing making it goes away;
//  - sirens, helicopters, rain, wind; every one-shot recipe plays without errors, they're capped and
//    they all clean up after themselves;
//  - volume settings, music modes, chase music, station switching, the background-tab mute;
//  - every station composes full songs (several seeds each) with sane lengths and only valid values.
// The stand-in throws on anything the browser would reject (NaN or infinite values, exponential ramps
// to 0, starting a source twice), so those are failures too.
// Exit code 1 on any failure.   npm run check:audio
import { bootGame } from "./headless.mjs";

/* ---------------- a Web Audio stand-in that records everything ---------------- */
const REC = { contexts: 0, nodes: 0, started: 0, endless: new Set(), errors: [] };
const bad = (msg) => { REC.errors.push(msg); throw new Error(msg); };
class Param {
  constructor(v) { this._v = v; this.ev = 0; }
  get value() { return this._v; }
  set value(v) { if (!Number.isFinite(v)) bad("param set to " + v); this._v = v; }
  _chk(v, t, name) { if (!Number.isFinite(v) || !Number.isFinite(t)) bad(`${name}(${v}, ${t})`); this.ev++; }
  setValueAtTime(v, t) { this._chk(v, t, "setValueAtTime"); this._v = v; return this; }
  linearRampToValueAtTime(v, t) { this._chk(v, t, "linearRamp"); this._v = v; return this; }
  exponentialRampToValueAtTime(v, t) { this._chk(v, t, "exponentialRamp"); if (v <= 0) bad("exponentialRamp to " + v); this._v = v; return this; }
  setTargetAtTime(v, t, tau) { this._chk(v, t, "setTargetAtTime"); if (!(tau >= 0)) bad("setTargetAtTime tau " + tau); this._v = v; return this; }
  cancelScheduledValues() { return this; }
}
class Node {
  constructor(ctx) { this.context = ctx; this.out = new Set(); REC.nodes++; }
  connect(d) { if (!d) bad("connect to nothing"); this.out.add(d); return d; }
  disconnect() { this.out.clear(); }
}
class Source extends Node {
  constructor(ctx) { super(ctx); this.startT = null; this.stopT = null; }
  start(t = 0) { if (this.startT !== null) bad("source started twice"); if (!Number.isFinite(t)) bad("start at " + t); this.startT = t; REC.started++; if (this.loop || this instanceof Osc) REC.endless.add(this); }
  stop(t = 0) { if (this.startT === null) bad("stop before start"); if (!Number.isFinite(t)) bad("stop at " + t); this.stopT = t; REC.endless.delete(this); }
}
class Osc extends Source { constructor(c) { super(c); this.type = "sine"; this.frequency = new Param(440); this.detune = new Param(0); this.wave = null; } setPeriodicWave(w) { if (!w || !w.re) bad("setPeriodicWave without a wave"); this.wave = w; this.type = "custom"; } }
class BufSrc extends Source { constructor(c) { super(c); this.buffer = null; this.loop = false; this.playbackRate = new Param(1); } }
class FakeCtx {
  constructor() { REC.contexts++; this.sampleRate = 8000; this.currentTime = 0; this.state = "running"; this.destination = new Node(this); }
  createGain() { const n = new Node(this); n.gain = new Param(1); return n; }
  createBiquadFilter() { const n = new Node(this); n.type = "lowpass"; n.frequency = new Param(350); n.Q = new Param(1); n.gain = new Param(0); return n; }
  createStereoPanner() { const n = new Node(this); n.pan = new Param(0); return n; }
  createDynamicsCompressor() { const n = new Node(this); for (const k of ["threshold", "knee", "ratio", "attack", "release"]) n[k] = new Param(0); return n; }
  createConvolver() { return new Node(this); }
  createWaveShaper() { const n = new Node(this); n.curve = null; return n; }
  createOscillator() { return new Osc(this); }
  createPeriodicWave(re, im) { if (re.length !== im.length) bad("periodic wave arrays differ"); for (const x of [...re, ...im]) if (!Number.isFinite(x)) bad("periodic wave value " + x); return { re: Float32Array.from(re), im: Float32Array.from(im) }; }
  createBufferSource() { return new BufSrc(this); }
  createBuffer(ch, len, sr) { const d = [...Array(ch)].map(() => new Float32Array(len)); return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: (i) => d[i] }; }
  resume() { this.state = "running"; return Promise.resolve(); }
  suspend() { this.state = "suspended"; return Promise.resolve(); }
  close() { this.state = "closed"; return Promise.resolve(); }
}

/* ---------------- boot ---------------- */
const m = await bootGame();
globalThis.AudioContext = FakeCtx;
const { ui } = await import("../src/game/ctx.js");
const AU = await import("../src/game/37-audio.js");
const MU = await import("../src/game/audio-music.js");
const SY = await import("../src/game/audio-synth.js");
const V = m["04"], P = m["05"], S = m["35"], W = m["11"], L = m["14"], C = m["18"], H = m["13"], TW = m["03"], K = m["06"];
let t = 0, fails = 0;
const fail = (msg) => { fails++; console.log("FAIL " + msg); };
const ctx = () => AU.A && AU.A.ctx;
const A_waves = () => AU.A.waves;
const frame = (dt = 1 / 60) => { t += dt; S.step(dt, t); if (ctx()) ctx().currentTime += dt; AU.updateAudio(dt); };
const run = (sec, each) => { for (let i = 0; i < Math.round(sec * 60); i++) { frame(); if (each) each(i); } };
const D = () => AU.audioDebug();
const calm = () => { W.law.stars = 0; W.law.heat = 0; W.law.reports.length = 0; C.pl.hp = 100; };
const guard = (name, fn) => { try { fn(); } catch (e) { fail(`${name}: ${e.message}`); } };
ui.cfgRef.current = { ...ui.cfgRef.current };
ui.setCfg = (f) => { ui.cfgRef.current = typeof f === "function" ? f(ui.cfgRef.current) : f; };

/* 1. nothing before a click or key */
run(1);
if (REC.contexts !== 0 || D() !== null) fail("audio started before any click or key press");
AU.unlockAudio();
if (!ctx()) fail("no audio after unlocking");
run(0.5);
const base = REC.endless.size;
console.log(`unlocked: ${base} looping sources, ${REC.nodes} nodes so far`);
// sources that run forever (started, never given a stop time): the looping voices. Music notes all get an end time.
const voiceLoops = () => REC.endless.size;
const vl0 = voiceLoops();

/* 2. driving: engine, gears, tyres */
calm();
const car = V.ownCar;
P.session.mode = "drive"; V.set_car(car);
car.pos.set(car.pos.x, 0, car.pos.z); car.vel.set(0, 0, 0);
const start = car.pos.clone(), h0 = car.heading;
guard("driving", () => {
  K.keys.f = true;
  let hz0 = null, maxGear = 1, maxHz = 0, engMin = 9;
  run(8, (i) => { calm(); const d = D(); if (i === 30) hz0 = d.engineHz; maxGear = Math.max(maxGear, d.gear); maxHz = Math.max(maxHz, d.engineHz); if (i > 60) engMin = Math.min(engMin, d.engine); });
  K.keys.f = false;
  const spd = car.vel.length() * 3.6;
  console.log(`driving 8 s: ${spd.toFixed(0)} km/h, engine ${hz0.toFixed(0)} -> up to ${maxHz.toFixed(0)} Hz, top gear ${maxGear}, engine level ≥ ${engMin.toFixed(2)}`);
  if (engMin < 0.08) fail(`engine too quiet while driving (${engMin})`);
  if (maxGear < 3) fail(`gearbox never got past gear ${maxGear}`);
  if (!(maxHz > hz0 * 1.4)) fail(`engine pitch didn't rise with speed (${hz0} -> ${maxHz})`);
  // handbrake turn: tyres
  K.keys.hb = true; K.keys.l = true; let sk = 0;
  run(1.5, () => { calm(); sk = Math.max(sk, D().skid); });
  K.keys.hb = false; K.keys.l = false;
  console.log(`handbrake slide: tyre squeal up to ${sk.toFixed(2)}`);
  if (sk < 0.05) fail("no tyre squeal in a handbrake slide");
});
/* 2b. engine tone: smooth, no harsh buzz, each engine type has its own character */
guard("engine tone", () => {
  const eng = AU.voices.engine;
  // nothing in the engine path distorts it
  const seen = new Set(), walk = (n) => { if (!n || seen.has(n)) return; seen.add(n); if (n.curve !== undefined) fail("engine sound goes through a distortion stage"); for (const o of n.out || []) walk(o); };
  walk(eng.a);
  if (eng.a.type !== "custom" || eng.b.type !== "custom") fail("engine isn't using its smooth engine waveform");
  // the waveform itself: render one period and measure it
  const measure = (w) => {
    const N = 2048, y = new Float32Array(N); let pk = 0, ss = 0;
    for (let i = 0; i < N; i++) { let v = 0; const ph = (i / N) * Math.PI * 2; for (let k = 1; k < w.re.length; k++) v += w.re[k] * Math.cos(k * ph) + w.im[k] * Math.sin(k * ph); y[i] = v; }
    for (const v of y) { pk = Math.max(pk, Math.abs(v)); ss += v * v; }
    const rms = Math.sqrt(ss / N), e = (k) => w.re[k] ** 2 + w.im[k] ** 2;
    let tot = 0, high = 0, half = 0, cen = 0;
    for (let k = 1; k < w.re.length; k++) { tot += e(k); if (k > 16) high += e(k); if (k % 2) half += e(k); cen += (k / 2) * e(k); }
    return { crest: pk / rms, high: high / tot, half: half / tot, centroid: cen / tot };
  };
  const kinds = ["car", "sports", "super", "suv", "van", "diesel", "bike"], M = {};
  for (const k of kinds) {
    const m = (M[k] = measure(A_waves()[k]));
    if (m.crest > 3.2) fail(`${k} engine waveform is spiky (crest ${m.crest.toFixed(2)})`);
    if (m.high > 0.06) fail(`${k} engine has too much harsh top end (${(m.high * 100).toFixed(1)}% above the 8th harmonic)`);
    if (m.half > 0.2) fail(`${k} engine is too rough (half-order energy ${(m.half * 100).toFixed(0)}%)`);
  }
  console.log("engine waveforms: " + kinds.map((k) => `${k} crest ${M[k].crest.toFixed(2)} rough ${(M[k].half * 100).toFixed(0)}%`).join(", "));
  // each car type: redline pitch and brightness in the right order (sports brighter, trucks and buses deeper)
  const types = {}, specs = { sedan: { mass: 1.0, maxSpd: 55 }, sports: { mass: 1.0, maxSpd: 70 }, super: { mass: 0.95, maxSpd: 90 }, suv: { mass: 1.35, maxSpd: 50 }, bus: { mass: 4.5, maxSpd: 34 } };
  for (const [name, sp] of Object.entries(specs)) {
    const keep = [car.baseSpec, car.spec];
    car.baseSpec = { ...car.baseSpec, ...sp }; car.spec = { ...car.spec, ...sp };
    eng.rpm = 0.95; eng.shiftT = 0; car.vel.set(Math.sin(car.heading) * sp.maxSpd * 0.98, 0, Math.cos(car.heading) * sp.maxSpd * 0.98);
    K.keys.f = true; for (let i = 0; i < 20; i++) { calm(); AU.updateAudio(1 / 60); ctx().currentTime += 1 / 60; } K.keys.f = false;
    types[name] = { kind: D().engineKind, hz: D().engineHz, lp: eng.lp.frequency.value };
    [car.baseSpec, car.spec] = keep; car.vel.set(0, 0, 0);
  }
  console.log("engine types near the redline: " + Object.entries(types).map(([n, x]) => `${n} (${x.kind}) ${x.hz.toFixed(0)} Hz, open to ${x.lp.toFixed(0)} Hz`).join(", "));
  if (new Set(Object.values(types).map((x) => x.kind)).size < 5) fail("cars, sports cars, supercars, SUVs and buses don't all sound different");
  if (!(types.super.hz > types.sports.hz && types.sports.hz > types.sedan.hz && types.sedan.hz > types.bus.hz)) fail("engine pitch order is wrong (supercar > sports > sedan > bus)");
  if (!(types.super.lp > types.sedan.lp && types.sedan.lp > types.bus.lp)) fail("brightness order is wrong (supercar > sedan > bus)");
  // gear shifts: revs dip cleanly and come back, never jump
  // (traffic can block the road; try again from the start, up to three times)
  let dips = 0, jumps = 0, maxStep = 0;
  for (let tr = 0; tr < 3 && dips < 2; tr++) {
    calm(); car.pos.copy(start); car.heading = h0; car.vel.set(0, 0, 0); eng.gear = 1; eng.rpm = 0.2;
    K.keys.f = true; frame(); let prev = D().engineHz, g = eng.gear; dips = 0;
    run(9, () => { calm(); const d = D(); maxStep = Math.max(maxStep, d.engineHz / prev); if (d.engineHz > prev * 1.12) jumps++; if (d.gear > g) dips++; g = d.gear; prev = d.engineHz; });
    K.keys.f = false; run(2, calm);
    console.log(`accelerating 9 s from a stop: ${dips} upshifts, biggest pitch step per frame x${maxStep.toFixed(3)}`);
  }
  if (dips < 2) fail(`only ${dips} gear changes while accelerating`);
  if (jumps > 0) fail(`engine pitch jumped ${jumps} times (should glide)`);
});
/* 3. getting out, switching vehicles, respawning: loops stop, never doubled */
guard("out of the car", () => {
  P.session.mode = "foot"; car.vel.set(0, 0, 0);
  run(1.2, calm);
  if (D().engine > 0.01) fail(`engine still running 1.2 s after getting out (${D().engine})`);
  if (D().skid > 0.01) fail("tyres still squealing on foot");
});
guard("switch vehicles", () => {
  const others = V.vehicles.filter((v) => v !== car && !v.isHeli && !v.isBike);
  for (let k = 0; k < 6; k++) {
    const v = k % 2 ? car : others[k % Math.max(1, others.length)] || car;
    V.set_car(v); P.session.mode = "drive"; K.keys.f = true; run(0.5, calm); K.keys.f = false;
    if (D().engine < 0.05) fail(`no engine after switching to ${v.kind}`);
  }
  V.set_car(car); P.session.mode = "foot"; run(1, calm);
  if (D().engine > 0.01) fail("engine left running after switching vehicles and getting out");
});
guard("respawn", () => {
  P.session.mode = "drive"; K.keys.f = true; run(1, calm); K.keys.f = false;
  L.respawnPlayer(); run(1.2, calm);
  const d = D();
  if (d.engine > 0.01 || d.skid > 0.01 || d.sirens.some((x) => x > 0.01)) fail(`sound left over after respawning (${JSON.stringify({ e: d.engine, s: d.skid, si: d.sirens })})`);
});
/* 4. sirens: police come for you, then go away */
guard("sirens", () => {
  P.session.mode = "foot"; V.set_car(car);
  W.law.stars = 3; W.law.heat = W.STAR_HEAT[3]; W.law.lastSeen = t;
  let sir = 0, cops = 0;
  run(25, () => { C.pl.hp = 100; W.law.lastSeen = t; sir = Math.max(sir, ...D().sirens); cops = Math.max(cops, V.vehicles.filter((v) => v.kind === "police").length); });
  console.log(`3 stars, 25 s: ${cops} police cars, siren level up to ${sir.toFixed(2)}`);
  if (cops && sir < 0.02) fail("police cars came but no siren was heard");
  L.clearPolice(); calm(); run(1.5, calm);
  // an ambulance or fire truck answering a call may still be out with its siren on; police ones must be gone
  const dd = D(), loud = dd.sirens.map((x, i) => [x, dd.sirenKinds[i], dd.sirenGone[i]]).filter(([x]) => x > 0.01);
  console.log(`after the police left: sirens ${JSON.stringify(loud)}`);
  if (loud.some(([, k, gone]) => k === "police" || gone)) fail("police sirens still going after the police were gone");
});
/* 5. helicopters */
guard("helicopters", () => {
  const h = V.vehicles.find((v) => v.isHeli);
  if (!h) { fail("no helicopter to test"); return; }
  P.session.mode = "foot"; P.player.pos.set(h.pos.x + 4, 0, h.pos.z);
  V.set_car(h); P.session.mode = "drive";
  run(3, calm);
  const up = D().rotorA;
  P.session.mode = "foot"; V.set_car(car);
  run(8, calm);
  const down = D().rotorA;
  console.log(`your helicopter: rotor ${up.toFixed(2)} spun up, ${down.toFixed(3)} 8 s after leaving it`);
  if (up < 0.05) fail("no rotor sound with the helicopter spooled up");
  if (down > 0.01) fail("rotor still heard after the helicopter spooled down");
  if (H.heli) {
    H.heli.on = true; H.heli.group.visible = true; H.heli.pos.set(P.player.pos.x + 20, 30, P.player.pos.z);
    frame(); const ph = D().rotorB;
    H.heli.on = false; H.heli.group.visible = false; run(1.5, calm);
    console.log(`police helicopter overhead: rotor ${ph.toFixed(2)}, gone: ${D().rotorB.toFixed(3)}`);
    if (ph < 0.05) fail("police helicopter overhead but silent");
    if (D().rotorB > 0.01) fail("police helicopter rotor still heard after it left");
  }
});
/* 6. rain and wind */
guard("weather", () => {
  TW.set_rainOn(true); run(3, calm); const r = D().rain;
  TW.set_rainOn(false); run(4, calm); const r0 = D().rain;
  console.log(`rain: ${r.toFixed(2)} on, ${r0.toFixed(3)} off`);
  if (r < 0.1) fail("no rain sound in the rain");
  if (r0 > 0.01) fail("rain sound left after the rain stopped");
  P.session.mode = "foot"; const y0 = P.player.pos.y; P.player.pos.y = y0 + 900;
  P.player.air = { vx: 0, vz: 0, vy: -50, chute: false, t: 0, hbPrev: true, openT: 0, noChute: true };
  run(0.5, () => { if (P.player.air) P.player.air.vy = -50; }); const w = D().wind;
  P.player.air = null; P.player.pos.y = y0; run(1, calm);
  console.log(`freefall wind: ${w.toFixed(2)}, landed: ${D().wind.toFixed(3)}`);
  if (w < 0.1) fail("no wind in freefall");
  if (D().wind > 0.01) fail("wind still blowing after landing");
});
/* 7. one-shots: every recipe, the cap, and the clean-up */
guard("one-shots", () => {
  const p = { x: P.player.pos.x + 3, y: 1, z: P.player.pos.z };
  for (const k of ["pistol", "revolver", "smg", "rifle", "shotgun", "sniper", "minigun", "rocket"]) AU.sfxShot(p, k);
  AU.sfxRocket(p); AU.sfxBoom(p.x, 1, p.z, 1.2); AU.sfxBoom(p.x + 300, 1, p.z, 1);
  for (const a of [1, 5, 20, 60]) { ctx().currentTime += 0.2; AU.sfxCrash(p.x, 1, p.z, a); }
  AU.sfxPunch(p.x, 1, p.z, false, false); ctx().currentTime += 0.1; AU.sfxPunch(p.x, 1, p.z, true, false); ctx().currentTime += 0.1; AU.sfxPunch(p.x, 1, p.z, false, true);
  for (const k of ["click", "open", "close", "map", "switch"]) AU.uiBeep(k);
  // the game's own events: a step cycle, doors, stars, wasted
  P.session.mode = "foot"; P.player.animSpeed = 5; run(1, () => { P.player.walkT += 0.3; });
  const before = D().stats.played;
  for (let i = 0; i < 300; i++) AU.sfxShot(p, "minigun");
  const d = D();
  console.log(`300 shots in one frame: ${d.live} sounds alive (cap 40), ${d.stats.dropped} skipped`);
  if (d.live > 40) fail(`one-shot cap broken (${d.live})`);
  if (d.stats.played <= before) fail("shots made no sound");
  run(4, calm);   // the audio clock moves on and the shots finish
  if (D().live !== 0) fail(`${D().live} one-shots still connected after they ended`);
  console.log(`4 s later: ${D().live} one-shots still connected`);
});
/* 8. stings and doors through the real game state */
guard("stings", () => {
  const p0 = D().stats.played;
  const pp = () => D().stats.played - p0, log = [];
  W.law.stars = 1; W.law.heat = W.STAR_HEAT[1]; W.law.lastSeen = t; frame(); log.push("star " + pp() + " " + W.law.stars);
  calm(); run(0.3); log.push("evaded " + pp());
  const cv = V.car; cv.pos.set(P.player.pos.x + 2, cv.pos.y, P.player.pos.z);
  for (const md of ["enter", "drive", "exit", "foot"]) { P.session.mode = md; AU.updateAudio(0.016); log.push(md + " " + pp()); }
  L.wasted(); frame(); log.push("wasted " + pp());
  console.log(log.join(", ")); const muf = D().muffle; L.set_overlayT(0); run(1, calm);
  console.log(`stings/doors: ${D().stats.played - p0} sounds, wasted muffle ${muf.toFixed(0)} Hz, after ${D().muffle.toFixed(0)} Hz`);
  if (D().stats.played - p0 < 6) fail("stars, doors and WASTED didn't all make sounds");
  if (muf > 2000) fail("WASTED screen didn't muffle the world");
});
/* 9. menu pause, volumes, music modes, chase, stations, background tab */
guard("menu and volumes", () => {
  ui.menuOpenRef.current = true; AU.updateAudio(0.016);
  const w = D().world, mus = D().music;
  ui.menuOpenRef.current = false; AU.updateAudio(0.016);
  console.log(`menu open: world ${w}, music ${mus.toFixed(2)}; closed: world ${D().world}`);
  if (w > 0.01) fail("game sounds keep playing in the pause menu");
  if (mus < 0.05) fail("music stopped in the pause menu");
  if (D().world < 0.99) fail("game sounds didn't come back after the menu");
  ui.setCfg((c) => ({ ...c, volMaster: 0, volMusic: 0.5 })); frame();
  if (D().master !== 0) fail(`master volume 0 didn't silence the game (${D().master})`);
  if (Math.abs(D().music - 0.225) > 0.01) fail(`music volume 0.5 gave ${D().music}, expected 0.225`);
  ui.setCfg((c) => ({ ...c, volMaster: 0.8, volMusic: 0.6 })); frame();
});
guard("music", () => {
  calm(); ui.setCfg((c) => ({ ...c, musicMode: "always", station: 0 })); run(1, calm);
  if (!D().song || D().song.station !== "neon") fail(`station 0 not playing (${JSON.stringify(D().song)})`);
  const st0 = REC.started; run(10, calm);
  const notes = REC.started - st0;
  console.log(`10 s of music: ${notes} notes and drum hits, now at bar ${D().song.bar} of "${D().song.title}"`);
  if (notes < 60) fail(`music hardly played (${notes} notes in 10 s)`);
  AU.nextStation(1, false); run(2, calm);
  if (D().song.station !== MU.STATIONS[1].id) fail(`N didn't change the station (${D().song.station})`);
  ui.setCfg((c) => ({ ...c, musicMode: "vehicle" })); P.session.mode = "foot"; run(2, calm);
  if (D().song) fail("radio kept playing on foot in in-vehicle mode");
  P.session.mode = "drive"; V.set_car(car); run(1, calm);
  if (!D().song) fail("radio didn't start in the car in in-vehicle mode");
  ui.setCfg((c) => ({ ...c, musicMode: "always" }));
  W.law.stars = 3; W.law.heat = W.STAR_HEAT[3]; run(1, () => { W.law.lastSeen = t; C.pl.hp = 100; });
  if (!D().song || !D().song.chase) fail("no chase music at 3 stars");
  L.clearPolice(); calm(); run(7, calm);
  if (!D().song || D().song.chase) fail("chase music didn't end after losing the police");
  ui.setCfg((c) => ({ ...c, musicMode: "off" })); run(2, calm);
  if (D().song) fail("music still playing with music off");
  ui.setCfg((c) => ({ ...c, musicMode: "always" })); run(0.5, calm);
  P.session.mode = "foot";
});
guard("background tab", () => {
  document.hidden = true; AU.updateAudio(0.016);
  const s1 = ctx().state;
  document.hidden = false; AU.updateAudio(0.016);
  if (s1 !== "suspended") fail("game kept playing in a background tab");
  if (ctx().state !== "running") fail("sound didn't come back with the tab");
});
ui.setCfg((c) => ({ ...c, station: 0 })); run(3, calm);   // (the lo-fi station adds its vinyl crackle loop while it plays)
const vl1 = voiceLoops();
console.log(`looping voices: ${vl0} at start, ${vl1} now (music notes included, all with an end time)`);
if (vl1 > vl0) fail(`looping voices grew from ${vl0} to ${vl1}: something is doubled`);

/* 10. every station composes whole songs with valid values */
guard("songs", () => {
  const A = { ctx: new FakeCtx(), noise: null };
  A.noise = SY.noiseBuffers(A.ctx);
  const dest = A.ctx.createGain(), rev = A.ctx.createGain();
  const lines = [];
  for (const st of [...MU.STATIONS, MU.CHASE]) {
    let minL = 1e9, maxL = 0, notes = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const p = MU.makePlayer(A, dest, rev, st, seed * 977, st === MU.CHASE);
      const n0 = REC.started;
      while (!p.done && A.ctx.currentTime < 600) { A.ctx.currentTime += 0.05; p.tick(A.ctx.currentTime); }
      const len = A.ctx.currentTime; A.ctx.currentTime = 0;
      p.stop(0);
      notes += REC.started - n0; minL = Math.min(minL, len); maxL = Math.max(maxL, len);
      if (!p.done) fail(`${st.name} seed ${seed} never ended`);
    }
    lines.push(`${st.name.padEnd(15)} songs ${minL.toFixed(0)}-${maxL.toFixed(0)} s, ${Math.round(notes / 4)} notes per song`);
    if (minL < 45 || maxL > 300) fail(`${st.name}: song lengths ${minL.toFixed(0)}-${maxL.toFixed(0)} s`);
    if (notes / 4 < 150) fail(`${st.name}: only ${notes / 4} notes per song`);
  }
  console.log(lines.join("\n"));
  const titles = new Set(); for (let s = 1; s <= 40; s++) titles.add(MU.songTitle(s));
  if (titles.size < 25) fail(`song titles repeat too much (${titles.size} of 40)`);
});

/* 11. clean shutdown */
guard("stop", () => {
  AU.stopAudio();
  if (D() !== null) fail("audio still there after the game closed");
  AU.updateAudio(0.016);
});
if (REC.errors.length) fail(`${REC.errors.length} invalid Web Audio call(s): ${[...new Set(REC.errors)].slice(0, 5).join("; ")}`);
console.log(fails ? `${fails} problem(s)` : "audio checks passed");
process.exit(fails ? 1 : 0);
