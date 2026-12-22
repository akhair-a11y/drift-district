// Sound manager: every sound in the game goes through here. All of it is generated (Web Audio), so
// there are no files to load. Volumes come from Settings > Audio (cfg.vol*), saved with the other settings.
//
// Busses:  music ─────────────────────────────┐
//          sfx (one-shots) ─┬─ world ─ muffle ─┼─ master ─ limiter ─ speakers
//          veh (engines…)  ─┤   (pause duck)   │
//          env (rain, wind)─┘                  │
//          ui (menus, HUD stings) ─────────────┘
// Looping sounds (engine, tyres, rotors, sirens, rain, wind, traffic) are a fixed set of voices made once;
// each frame sets their volume and pitch from what the game is doing, so a loop can never be doubled and
// it falls silent by itself when you leave the car, respawn or walk away. One-shots (shots, crashes,
// steps…) are made on demand, capped in number, and disconnect themselves when they end.
import { riding } from "./25-passengers.js";
import { SWIM } from "./swim.js";
import { ui } from "./ctx.js";
import { camera, online, remoteVehs } from "./00-scene.js";
import { rainOn, wet, nightF } from "./03-time-weather.js";
import { car, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { traffic } from "./07-traffic.js";
import { law } from "./11-wanted.js";
import { race, rtNow } from "./26-race-core.js";
import { helis } from "./13-police-heli-hq.js";
import { flash, lastFate, overlayT } from "./14-law-loop.js";
import { curW, pl } from "./18-combat-core.js";
import { mapOpen, remapEv } from "./32-maps.js";
import { playerInp } from "./34-vehicle-physics.js";
import { gb, resetGearbox } from "./gearbox.js";
import * as S from "./audio-synth.js";
import { reloadStep } from "./reload-sfx.js";
import { CHASE, STATIONS, makePlayer } from "./audio-music.js";

// state owned by this file
export let A, E, voices, music, stats;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const VOICE_CAP = 40;

// ---------------- set-up (on the first click or key: browsers only allow sound after one) ----------------
let listeners = [];
function on(target, ev, fn, opt) { target.addEventListener(ev, fn, opt); listeners.push([target, ev, fn, opt]); }
export function unlockAudio() {
  if (A) { if (A.ctx.state === "suspended" && !hiddenMute()) A.ctx.resume(); return A; }
  const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  let ctx;
  // a little more buffer than "interactive", so a busy frame doesn't make it crackle (Dec 14)
  try { ctx = new AC({ latencyHint: "balanced" }); } catch (e) { return null; }
  A = { ctx, noise: S.noiseBuffers(ctx) };
  build();
  if (ctx.state === "suspended") ctx.resume();
  if (E) E.unlocked = true;
  return A;
}
function gain(v = 1, to) { const g = A.ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
function filter(type, f, q = 0.7, to) { const b = A.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; }
function panner(to) {
  if (A.ctx.createStereoPanner) { const p = A.ctx.createStereoPanner(); if (to) p.connect(to); return p; }
  const g = gain(1, to); g.pan = { value: 0, setTargetAtTime() {} }; return g;   // very old browsers: no panning
}
function loopNoise(kind, to) { const s = S.noiseSrc(A, kind, true); s.connect(to); s.start(0, Math.random() * 1.5); return s; }
function oscN(type, f, to) { const o = A.ctx.createOscillator(); o.type = type; o.frequency.value = f; if (to) o.connect(to); o.start(); return o; }
// Glide a setting toward v. Every frame sets dozens of these; most of the time the target hasn't changed (a silent
// voice held at 0, a filter left open), and each call still adds an event to the audio thread's timeline (about
// 1,200 to 1,800 a second). So a target the same as the last one is skipped (fix Dec 14: crackly, laggy sound when busy).
const lastSet = new WeakMap();
const set = (p, v, tau = 0.05) => {
  const was = lastSet.get(p);
  if (was !== undefined && Math.abs(v - was) <= Math.max(1e-4, Math.abs(was) * 0.002)) { stats.skippedSets++; return; }
  lastSet.set(p, v); stats.sets++;
  p.setTargetAtTime(v, A.ctx.currentTime, tau);
};

function build() {
  const c = A.ctx, B = (A.bus = {});
  B.limiter = c.createDynamicsCompressor();
  B.limiter.threshold.value = -8; B.limiter.knee.value = 6; B.limiter.ratio.value = 12; B.limiter.attack.value = 0.003; B.limiter.release.value = 0.2;
  B.limiter.connect(c.destination);
  B.master = gain(0, B.limiter);
  B.music = gain(0, B.master);
  B.musicRev = c.createConvolver(); B.musicRev.buffer = S.impulse(c, 2.4, 2.6); B.musicRev.connect(B.music);
  B.muffle = filter("lowpass", 20000, 0.5, B.master);
  B.world = gain(1, B.muffle);
  B.sfx = gain(1, B.world); B.veh = gain(1, B.world); B.env = gain(1, B.world);
  B.ui = gain(1, B.master);
  B.rev = c.createConvolver(); B.rev.buffer = S.impulse(c, 1.7, 3.2);
  B.revSend = gain(0.22, B.rev); B.rev.connect(B.world);
  B.sfx.connect(B.revSend);
  // ---- the looping voices
  const V = (voices = {});
  // engine tones: one smooth waveform per engine type, made from the firing harmonics (see ENGINE below)
  A.waves = {};
  for (const k in ENGINE) A.waves[k] = engineWave(c, ENGINE[k]);
  // your engine: two copies of the engine waveform a hair apart (a smooth, full tone, no buzz),
  // a soft intake rush that rises with the revs, then a gentle low-pass that opens with throttle
  // and a body resonance that gives each engine type its character. No distortion stage.
  {
    const out = gain(0, B.veh), bass = filter("lowshelf", 190, 0, out); bass.gain.value = 8;   // more low end (Dec 13)
    const body = c.createBiquadFilter(); body.type = "peaking"; body.frequency.value = 300; body.Q.value = 1.1; body.gain.value = 4; body.connect(bass);
    const lp = filter("lowpass", 900, 0.6, body), mix = gain(1, lp);
    const a = oscN("sine", 40, gain(0.75, mix)), b = oscN("sine", 40, gain(0.3, mix));
    const sub = oscN("sine", 40, gain(0.28, mix));   // a clean sine on the firing note under the engine tone
    a.setPeriodicWave(A.waves.car); b.setPeriodicWave(A.waves.car);
    const hissBp = filter("bandpass", 800, 0.8), hiss = gain(0.03, out); hissBp.connect(hiss); loopNoise("pink", hissBp);
    V.engine = { out, lp, body, bass, sub, a, b, hissBp, hiss, cls: "car", gear: 1, rpm: 0.1, shiftT: 0, on: 0, f: 40, cut: 0 };
  }
  const wake = gain(0, B.veh);
  loopNoise("pink", filter("bandpass", 1300, 0.6, wake));
  V.wake = wake;
  // tyres: squeal (resonant noise) + scrub
  {
    const out = gain(0, B.veh), bp = filter("bandpass", 1100, 5, out), bp2 = filter("bandpass", 380, 1, out);
    loopNoise("white", bp); loopNoise("pink", gain(0.5, bp2));
    V.skid = { out, bp };
  }
  // your horn: two sawtooth notes a third apart through a nasal band-pass (held while the key is down)
  {
    const out = gain(0, B.veh), lp = filter("lowpass", 3200, 0.7, out), bp = filter("bandpass", 1200, 0.9, lp);
    const o1 = oscN("sawtooth", 415, gain(0.5, bp)), o2 = oscN("sawtooth", 523, gain(0.5, bp));
    V.horn = { out, o1, o2, kind: "" };
  }
  // helicopters: chopped noise (blade slap) + turbine whine; one for the nearest heli you can fly, one for the police heli
  const rotor = () => {
    const pn = panner(B.veh), out = gain(0, pn), am = gain(0.5, out), lp = filter("lowpass", 600, 0.8, am);
    loopNoise("pink", lp);
    const lfo = oscN("square", 20), depth = gain(0.45); lfo.connect(depth); depth.connect(am.gain);
    const whine = gain(0, out), wOsc = oscN("sine", 2000, whine);
    const thud = gain(0, out); oscN("sine", 55, thud);
    return { pn, out, lp, lfo, whine, wOsc, thud };
  };
  V.rotorA = rotor(); V.rotorB = rotor();
  // sirens (two nearest), AI engines (two nearest drivable cars)
  V.sirens = [0, 1].map(() => {
    const pn = panner(B.veh), out = gain(0, pn), bp = filter("bandpass", 1300, 0.8, out);
    const o1 = oscN("triangle", 800, bp), o2 = oscN("square", 800, gain(0.25, bp));
    return { pn, out, o1, o2, v: null, ph: Math.random() * 4 };
  });
  V.ai = [0, 1].map(() => {
    const pn = panner(B.veh), out = gain(0, pn), bass = filter("lowshelf", 190, 0, out); bass.gain.value = 6;
    const lp = filter("lowpass", 700, 0.6, bass);
    const o1 = oscN("sine", 40, gain(0.8, lp)); o1.setPeriodicWave(A.waves.car);
    return { pn, out, lp, o1, cls: "car", v: null };
  });
  // ambience: rain, wind, traffic hum, city bed
  { const out = gain(0, B.env), lp = filter("lowpass", 9000, 0.5, out), hp = filter("highpass", 450, 0.5, lp); loopNoise("pink", hp); V.rain = { out, lp }; }
  { const out = gain(0, B.env), bp = filter("bandpass", 400, 0.6, out); loopNoise("white", bp); V.wind = { out, bp }; }
  { const out = gain(0, B.env), lp = filter("lowpass", 320, 0.6, out); loopNoise("brown", lp); V.traffic = { out }; }
  { const out = gain(0, B.env), lp = filter("lowpass", 180, 0.5, out); loopNoise("brown", lp); V.city = { out }; }
  applyVolumes(true);
}
// ---------------- volumes (Settings > Audio) ----------------
let volKey = "";
function cfg() { return (ui.cfgRef && ui.cfgRef.current) || {}; }
function vol(k, d) { const v = cfg()[k]; return typeof v === "number" && isFinite(v) ? clamp(v) : d; }
function applyVolumes(now) {
  const c = cfg(), k = [c.volMaster, c.volMusic, c.volSfx, c.volVeh, c.volEnv, c.volUi].join();
  if (k === volKey && !now) return;
  volKey = k;
  const B = A.bus, cv = (x) => x * x;   // sliders are perceptual: square them
  set(B.master.gain, cv(vol("volMaster", 0.8)), 0.03);
  set(B.music.gain, cv(vol("volMusic", 0.6)) * 0.9 * (music ? music.duck : 1), 0.12);
  set(B.sfx.gain, cv(vol("volSfx", 0.9)), 0.03);
  set(B.veh.gain, cv(vol("volVeh", 0.3)), 0.03);
  set(B.env.gain, cv(vol("volEnv", 0.75)), 0.03);
  set(B.ui.gain, cv(vol("volUi", 0.7)), 0.03);
}
function hiddenMute() { return typeof document !== "undefined" && document.hidden && cfg().bgMute !== false; }

// ---------------- where things are relative to you ----------------
const L = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
function listen() {
  camera.updateMatrixWorld();
  const e = camera.matrixWorld.elements;
  L.x = camera.position.x; L.y = camera.position.y; L.z = camera.position.z;
  const rl = Math.hypot(e[0], e[2]) || 1; L.rx = e[0] / rl; L.rz = e[2] / rl;   // camera's right, flat
}
// volume and side for a sound at (x, y, z): full inside `ref` metres, then falls off; nothing past `max`
function place(x, y, z, ref = 8, max = 160) {
  const dx = x - L.x, dy = (y ?? L.y) - L.y, dz = z - L.z, d = Math.hypot(dx, dy, dz);
  let g = d <= ref ? 1 : ref / (ref + (d - ref) * 1.1);
  if (d > max * 0.7) g *= clamp((max - d) / (max * 0.3));
  const pan = d < 0.5 ? 0 : clamp(((dx * L.rx + dz * L.rz) / d) * 0.85, -0.85, 0.85);
  return { g, pan, d, far: clamp(d / max) };
}

// ---------------- one-shots ----------------
// one-shots still sounding: [end time on the audio clock, nodes]. Cleared by the audio clock, not timers,
// so a paused or background tab never piles them up and they are freed exactly when they finish.
let shots = [];
function pruneShots() {
  if (!A || !shots.length) return;
  const now = A.ctx.currentTime;
  let k = 0;
  for (const sh of shots) {
    if (sh[0] > now) { shots[k++] = sh; continue; }
    for (const n of sh[1]) try { n.disconnect(); } catch (e) { /* gone */ }
  }
  shots.length = k;
}
const lastT = {};
function oneShot(bus, recipe, x, y, z, opts = {}) {
  if (!A || A.ctx.state === "closed") return false;
  const { ref = 8, max = 160, vol: v = 1, gap = 0, key = null, args = [], tag = null } = opts;
  const t = A.ctx.currentTime;
  if (key && gap && t - (lastT[key] ?? -9) < gap) return false;
  pruneShots();
  if (shots.length >= VOICE_CAP) { stats.dropped++; return false; }
  const at = x == null ? { g: 1, pan: 0, far: 0 } : place(x, y, z, ref, max);
  if (at.g * v < 0.01) return false;
  if (key) lastT[key] = t;
  const out = gain(at.g * v), pn = panner(), lp = filter("lowpass", 20000 * Math.pow(1 - at.far, 2.2) + 700, 0.5);
  out.connect(pn); pn.connect(lp); lp.connect(bus);
  if (pn.pan) pn.pan.value = at.pan;
  const dur = recipe(A, out, t + 0.005, ...args, at.far) || 1;
  stats.played++;
  const tg = tag || key || recipe.name || "?"; stats.by[tg] = (stats.by[tg] || 0) + 1;
  shots.push([t + dur + 0.6, [out, pn, lp], t]);
  return true;
}
// --- called from the game
export function sfxShot(p, kind) {
  if (kind === "rocket") return;   // launchers get their own whoosh (sfxRocket)
  oneShot(A && A.bus.sfx, (A2, out, t, k, far) => S.gunshot(A2, out, t, k, far), p.x, p.y, p.z, { ref: 6, max: 260, vol: kind === "minigun" ? 0.6 : 1, args: [kind] });
}
export function sfxRocket(p) { oneShot(A && A.bus.sfx, S.rocketLaunch, p.x, p.y, p.z, { ref: 6, max: 160 }); }
export function sfxBoom(x, y, z, power = 1) {
  oneShot(A && A.bus.sfx, (A2, out, t, pw, far) => S.explosion(A2, out, t, pw, far), x, y, z, { ref: 18, max: 500, vol: 1.2, args: [power] });
}
export function sfxCrash(x, y, z, amount) {
  if (amount < 0.8) return;
  oneShot(A && A.bus.sfx, (A2, out, t, a) => S.crash(A2, out, t, a), x, y, z, { ref: 8, max: 140, vol: amount < 3 ? 0.4 : clamp(0.5 + amount / 40, 0, 1.3), key: "crash", gap: amount > 12 ? 0.03 : 0.09, args: [amount] });
}
// stage 15.5: a car window shatters (glass-break.js); size = the pane's area in m2
export function sfxGlass(x, y, z, size = 0.4) {
  oneShot(A && A.bus.sfx, (A2, out, t, s, far) => S.glassShatter(A2, out, t, s, far), x, y, z, { ref: 6, max: 90, vol: 0.9, key: "glass", gap: 0.04, args: [size], tag: "glass" });
}
export function sfxPunch(x, y, z, heavy, bat) {
  oneShot(A && A.bus.sfx, (A2, out, t, h, b) => S.punch(A2, out, t, h, b), x, y, z, { ref: 5, max: 60, key: "punch", gap: 0.04, args: [heavy, bat] });
}
// the wrestling ring: bell, canvas slams, the referee's count, a whiff, the crowd
export function sfxRing(kind, x, y, z) {
  const bus = A && (kind === "cheer" || kind === "bell" || kind === "bell3" ? A.bus.sfx : A.bus.sfx);
  oneShot(bus, (A2, out, t, k) => S.ring(A2, out, t, k), x, y, z, { ref: kind === "cheer" || kind.startsWith("bell") ? 14 : 7, max: 120, key: "ring" + kind, gap: 0.05, args: [kind] });
}
// stage 18.1: bullet impacts (h.kind from rayHit), dry fire, race and activity stings
const IMPACT = { wall: "wall", ground: "ground", veh: "metal", traffic: "metal", pheli: "metal", heli: "metal" };
// Short filtered bursts use the same distance, cooldown and voice cap as other impacts.
function splashNoise(a, out, t, duration) {
  const src = S.noiseSrc(a, "pink"), env = gain(0, out), bp = filter("bandpass", 2500, 0.65, env);
  src.connect(bp);
  bp.frequency.exponentialRampToValueAtTime(320, t + duration);
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(0.9, t + 0.024);
  env.gain.exponentialRampToValueAtTime(0.001, t + duration);
  src.start(t); src.stop(t + duration);
  return duration;
}
function waterSound(p, key, vol, duration) {
  if (A) oneShot(A.bus.sfx, splashNoise, p.x, p.y, p.z, { ref: 6, max: 65, key, gap: 0.08, vol, args: [duration] });
}
export function sfxImpact(kind, p) {
  if (kind === "water") return waterSound(p, "waterHit", 0.7, 0.22);
  const k = IMPACT[kind];
  if (!k || !p || !A) return;
  oneShot(A.bus.sfx, (A2, out, t, kk, far) => S.impact(A2, out, t, kk, far), p.x, p.y, p.z, { ref: 3, max: 70, vol: 0.7, key: "imp", gap: 0.02, args: [k], tag: "impact:" + k });
}
// stage 23: a zombie groans (mg-npc.js); deep for the big ones
export function sfxGroan(x, y, z, deep = 0) {
  oneShot(A && A.bus.sfx, (A2, out, t, dp, far) => S.groan(A2, out, t, dp, far), x, y, z, { ref: 5, max: 55, vol: 0.85, key: "groan", gap: 0.35, args: [deep] });
}
export function sfxDryFire() { if (A) oneShot(A.bus.sfx, S.dryFire, null, 0, 0, { key: "dry", gap: 0.22 }); }
export function sfxSting(kind) { if (A) oneShot(A.bus.ui, (A2, out, t, k) => S.sting(A2, out, t, k), null, 0, 0, { args: [kind], key: "st" + kind, gap: 0.3 }); }
export function uiBeep(kind) { if (A) oneShot(A.bus.ui, (A2, out, t, k) => S.uiSound(A2, out, t, k), null, 0, 0, { args: [kind], key: "ui" + kind, gap: 0.03 }); }

// ---------------- the soundtrack ----------------
const songN = {};
function stationList() { return STATIONS; }
export function audioInfo() {
  const c = cfg(), st = STATIONS[((c.station | 0) % STATIONS.length + STATIONS.length) % STATIONS.length];
  const p = music && music.cur;
  return { ready: !!A, station: st.name, genre: st.genre, radioOff: !!c.radioOff, playing: p ? p.station.name : null, title: p ? p.title : null, chase: !!(p && p.chase), stations: stationList() };
}
// . (period) steps through the stations and then RADIO OFF (, or SHIFT + . backwards), like a car radio (N until 33.6)
export function nextStation(dir = 1, announce = true) {
  const c = cfg(), n = STATIONS.length, at = c.radioOff ? n : (((c.station | 0) % n) + n) % n;
  const k = (((at + dir) % (n + 1)) + n + 1) % (n + 1), off = k === n, i = off ? (((c.station | 0) % n) + n) % n : k;
  if (ui.setCfg) ui.setCfg((o) => ({ ...o, station: i, radioOff: off }));
  if (ui.cfgRef) ui.cfgRef.current = { ...ui.cfgRef.current, station: i, radioOff: off };
  if (A) oneShot(A.bus.ui, (A2, out, t) => S.sting(A2, out, t, "radio"), null, 0, 0);
  if (announce) {
    if (off) { E.selfMsg = "RADIO OFF"; flash(E.selfMsg, "#ffd38a", 1.6); }
    else music.announce = true;
  }
  return off ? -1 : i;
}
export function nextSong() { if (music && music.cur) music.skip = true; }
function wantMusic() {
  const c = cfg(), mode = c.musicMode || "always";
  if (mode === "off") return null;
  if (music.chaseOn && c.chaseMusic !== false) return CHASE;
  if (c.radioOff) return null;
  if (mode === "vehicle" && session.mode !== "drive") return null;
  return STATIONS[(((c.station | 0) % STATIONS.length) + STATIONS.length) % STATIONS.length];
}
function updateMusic(dt) {
  // chase music: from 2 stars, until the stars have been gone for a few seconds
  if (law.stars >= 2) { music.chaseOn = true; music.calm = 0; }
  else if (music.chaseOn && law.stars === 0) { music.calm += dt; if (music.calm > 5) music.chaseOn = false; }
  const want = wantMusic(), cur = music.cur, now = A.ctx.currentTime;
  if (!want) { if (cur) { cur.fade(0, 1.2); cur.stop(1.3); music.cur = null; } return; }
  if (!cur || cur.station.id !== want.id || cur.done || music.skip) {
    music.skip = false;
    if (cur) { cur.fade(0, cur.done ? 0.3 : 1.2); cur.stop(1.4); }
    songN[want.id] = (songN[want.id] ?? Math.floor(Math.random() * 1000)) + 1;
    const p = makePlayer(A, A.bus.music, A.bus.musicRev, want, songN[want.id] * 7919 + want.id.length * 131, want === CHASE);
    p.fade(0.85, cur ? 1.5 : 2.5);
    music.cur = p;
    if (music.announce) { music.announce = false; E.selfMsg = want.name + " · " + p.title; flash(E.selfMsg, "#ffd38a", 2.4); }
  }
  // quieter in menus and on the WASTED / BUSTED screen
  const duck = (ui.menuOpenRef && ui.menuOpenRef.current) || overlayT > 0 ? 0.55 : 1;
  if (Math.abs(duck - music.duck) > 0.01) { music.duck = duck; volKey = ""; }
  music.cur.tick(now);
}

// ---------------- every frame ----------------
// Each engine type: firing frequency at idle and at the redline (Hz: revs per second x cylinders / 2),
// how fast its harmonics fall away (higher = smoother, darker), how much "half-order" burble there is
// (the uneven pulses of a V8), the filter range (closed throttle .. full throttle), the body resonance,
// and how much intake rush. Sports engines are brighter and spin higher; trucks and buses are deep and slow.
const ENGINE = {
  outboard: { f0: 53, f1: 360, roll: 1.15, half: 0.21, c0: 580, c1: 4100, bodyF: 370, bodyG: 4, nz: 0.075 },
  car:    { f0: 42, f1: 330, roll: 1.35, half: 0.12, c0: 700, c1: 3600, bodyF: 420, bodyG: 3, nz: 0.035 },   // smooth six
  sports: { f0: 58, f1: 520, roll: 1.15, half: 0.28, c0: 900, c1: 5200, bodyF: 520, bodyG: 4, nz: 0.04 },   // V8, a little burble
  super:  { f0: 78, f1: 700, roll: 0.95, half: 0.06, c0: 1100, c1: 7500, bodyF: 900, bodyG: 4, nz: 0.045 },  // V10/V12 scream
  suv:    { f0: 40, f1: 280, roll: 1.4, half: 0.3, c0: 600, c1: 3000, bodyF: 300, bodyG: 4, nz: 0.035 },    // big V8, deeper
  van:    { f0: 38, f1: 250, roll: 1.5, half: 0.15, c0: 550, c1: 2600, bodyF: 280, bodyG: 3, nz: 0.04 },
  diesel: { f0: 30, f1: 120, roll: 1.25, half: 0.2, c0: 450, c1: 1900, bodyF: 180, bodyG: 5, nz: 0.08 },    // truck / bus / fire truck
  bike:   { f0: 46, f1: 440, roll: 1.1, half: 0.05, c0: 1000, c1: 6500, bodyF: 700, bodyG: 3, nz: 0.05 },
  luxury: { f0: 49, f1: 310, roll: 1.7, half: .12, c0: 470, c1: 2600, bodyF: 340, bodyG: 2, nz: .018 },
  trail:  { f0: 35, f1: 251, roll: 1.3, half: .38, c0: 550, c1: 2800, bodyF: 245, bodyG: 5, nz: .045 },
  muscle: { f0: 34, f1: 300, roll: 1.25, half: 0.55, c0: 600, c1: 3800, bodyF: 240, bodyG: 6, nz: 0.04 },   // stage 15.2: big lumpy V8, deep and loud
};
const SPORTY = { sports: 0, super: 0, bike: 0, muscle: 1 };   // engines that pop on a shift or lift-off (value: deeper pops)
// A waveform at half the firing frequency: the even harmonics are the firing harmonics (falling off smoothly),
// the odd ones are the softer half-order pulses. Fixed scattered phases keep the wave round instead of spiky.
function engineWave(c, P) {
  const N = 24, re = new Float32Array(N + 1), im = new Float32Array(N + 1);
  let seed = 7;
  for (let k = 1; k <= N; k++) {
    const amp = k % 2 === 0 ? 1 / Math.pow(k / 2, P.roll) : P.half / Math.pow(k, P.roll * 0.8);
    seed = (seed * 16807) % 2147483647; const ph = (seed / 2147483647) * Math.PI * 2;
    re[k] = amp * Math.cos(ph); im[k] = amp * Math.sin(ph);
  }
  return c.createPeriodicWave(re, im);
}
function engineKind(v) {
  if (v.isBoat) return "outboard";
  if (v.isBike) return "bike";
  const s = v.baseSpec || v.spec || {};
  if (s.sound && ENGINE[s.sound]) return s.sound;   // a vehicle can name its engine sound (stage 15.4 cars)
  if (s.mass >= 2.2) return "diesel";
  if (s.mass >= 1.5) return "van";
  if (s.mass >= 1.3) return "suv";
  if (s.maxSpd >= 85) return "super";
  if (s.maxSpd >= 65) return "sports";
  return "car";
}
function updateEngine(dt) {
  const passenger = riding?.veh?.isBoat;
  const v = passenger ? riding.veh : car;
  const V = voices.engine, on = (passenger || session.mode === "drive") && v && !v.isHeli && !v.wreck && overlayT <= 0;
  const wash = on && v.isBoat ? clamp(v.vel.length() / v.bt.maxSpd) : 0;
  set(voices.wake.gain, wash * (0.28 + 0.08 * Math.sin(A.ctx.currentTime * 9)), 0.08);
  if (wash > 0.4) {
    E.slap = (E.slap || 0) + dt * wash;
    if (E.slap > 0.48) { E.slap = 0; waterSound(v.pos, "hull", wash * 0.45, 0.3); }
  }
  V.on += ((on ? 1 : 0) - V.on) * Math.min(1, dt * (on ? 2.5 : 4));
  if (V.on < 0.003) { set(V.out.gain, 0, 0.05); set(voices.skid.out.gain, 0, 0.06); V.pg = 1; V.pthr = 0; return; }
  const kind = engineKind(v), P = ENGINE[kind], fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  if (V.cls !== kind) {
    V.cls = kind; V.a.setPeriodicWave(A.waves[kind]); V.b.setPeriodicWave(A.waves[kind]);
    V.body.frequency.value = P.bodyF; V.body.gain.value = P.bodyG;
  }
  // revs and gear come from the shared gearbox (gearbox.js), so the HUD's gear and the sound agree
  const thr = on && gb.thr ? 1 : 0, vF = v.vel.x * fx + v.vel.z * fz;
  V.gear = gb.gear; V.rpm = gb.rpm; V.shiftT = gb.shiftT; V.cut = gb.cut;
  if (v.isBoat) {
    V.gear = 1; V.shiftT = V.cut = 0;
    V.rpm = v.spool * (0.1 + 0.9 * wash);
  }
  const pitch = v.boatKind === "speed" ? 1.32 : v.boatKind === "cruiser" ? 0.66 : 1;
  const r = 0.06 + 0.94 * V.rpm, f = (P.f0 + (P.f1 - P.f0) * r) * pitch, boost = v.boosting ? 1 : 0;
  const load = (thr ? 1 : 0.2) * (1 - 0.7 * V.cut);
  V.f = f;
  // stage 15.2: a soft clunk on every upshift; sporty engines also pop, and crackle when you lift off at high revs
  if (on && !v.isBoat && V.on > 0.5 && !v.airborne) {
    const deep = SPORTY[kind], ax = v.pos.x, ay = v.pos.y + 0.5, az = v.pos.z;
    if (gb.gear > (V.pg || 1)) {
      oneShot(A.bus.veh, S.gearClunk, ax, ay, az, { ref: 4, max: 30, key: "clunk", gap: 0.2, vol: 0.8 });
      if (deep !== undefined) oneShot(A.bus.veh, (A2, out, t, n, d) => S.exhaustPop(A2, out, t, n, d), ax, ay, az, { ref: 5, max: 70, key: "pop", gap: 0.25, args: [1 + (Math.random() < 0.5 ? 1 : 0), deep] });
    }
    if (deep !== undefined && V.pthr && !thr && V.rpm > 0.5 && Math.abs(vF) > 8)
      oneShot(A.bus.veh, (A2, out, t, n, d) => S.exhaustPop(A2, out, t, n, d), ax, ay, az, { ref: 5, max: 70, key: "crackle", gap: 1.2, args: [3 + Math.floor(Math.random() * 3), deep] });
  }
  V.pg = gb.gear; V.pthr = thr;
  // the waveform runs at half the firing frequency (so the half-order burble fits in)
  set(V.a.frequency, f / 2, 0.03); set(V.b.frequency, (f / 2) * 1.0035, 0.03); set(V.sub.frequency, f, 0.03);
  set(V.hissBp.frequency, 500 + f * 4, 0.06); set(V.hiss.gain, P.nz * (0.4 + load + boost) * (0.5 + r), 0.08);
  set(V.lp.frequency, P.c0 + (P.c1 - P.c0) * (0.35 * r + 0.45 * load * r) + 1200 * boost, 0.06);
  set(V.out.gain, V.on * (0.12 + 0.1 * load + 0.08 * r) * (v.boatKind === "speed" ? 1.25 : kind === "diesel" ? 1.1 : 1), 0.06);
  // tyres
  const vR = v.vel.x * Math.cos(v.heading) - v.vel.z * fx, slip = Math.abs(vR), spd = v.vel.length();
  const braking = playerInp.b && vF > 4, hb = playerInp.hb && spd > 5;
  const sq = on && !v.isBoat && !v.airborne && !v.isHeli ? clamp((slip - 2.6) / 6) + (braking ? clamp((spd - 6) / 25) * 0.35 : 0) + (hb ? 0.3 : 0) : 0;
  set(voices.skid.out.gain, clamp(sq) * 0.42, 0.06);
  set(voices.skid.bp.frequency, 900 + clamp(slip / 14) * 500 + Math.random() * 60, 0.05);
}
function setRotor(R, h, spool, pos, ref) {
  if (!h || spool < 0.01) { set(R.out.gain, 0, 0.2); set(R.whine.gain, 0, 0.2); set(R.thud.gain, 0, 0.2); return; }
  const at = place(pos.x, pos.y, pos.z, ref, 400);
  const blade = 4 * (1.2 + 4.4 * spool);
  set(R.lfo.frequency, blade, 0.1);
  set(R.lp.frequency, 350 + 650 * spool * (1 - at.far * 0.7), 0.1);
  set(R.out.gain, at.g * spool * 0.55, 0.1);
  set(R.whine.gain, at.g * spool * spool * 0.035 * (1 - at.far), 0.1);
  set(R.thud.gain, at.g * spool * 0.25, 0.1);
  set(R.pn.pan, at.pan, 0.05);
  set(R.wOsc.frequency, 1400 + 1400 * spool, 0.1);
}
function updateRotors() {
  // the nearest helicopter you could fly (usually yours) and the police helicopter
  let best = null, bd = 1e9;
  for (const v of vehicles) if (v.isHeli && v.spool > 0.01) { const d = Math.hypot(v.pos.x - L.x, v.pos.z - L.z); if (d < bd) { bd = d; best = v; } }
  setRotor(voices.rotorA, best, best ? best.spool : 0, best ? best.pos : null, best === car && session.mode === "drive" ? 14 : 10);
  // police: the nearest one still in the air (there can be two from stage 10)
  let ph = null, pd = 1e9;
  for (const h of helis) if (h.on && !h.landed && h.group && h.group.visible) { const d = Math.hypot(h.pos.x - L.x, h.pos.z - L.z); if (d < pd) { pd = d; ph = h; } }
  setRotor(voices.rotorB, ph, ph ? 1 : 0, ph ? ph.pos : null, 14);
}
const sirenT = new WeakMap();
function sirenOn(v, now) {
  const r = v.lbR && v.lbR.color, b = v.lbB && v.lbB.color;
  if (r && (Math.max(r.r, r.g, r.b) > 1.5 || (b && Math.max(b.r, b.g, b.b) > 1.5))) sirenT.set(v, now);
  const lit = now - (sirenT.get(v) ?? -9) < 0.4;
  return lit && (v.vel.length() > 1.5 || (v.kind === "police" && law.stars > 0 && !(v.ai && v.ai.deployed)));
}
function updateSirens(now, dt) {
  const cand = [];
  for (const list of [vehicles, remoteVehs || []]) for (const v of list) {
    if (v === car && session.mode === "drive") { if (v.lbR && sirenOn(v, now)) cand.push([0, v]); continue; }
    if (!v.lbR || v.wreck) continue;
    if (!sirenOn(v, now)) continue;
    const d = Math.hypot(v.pos.x - L.x, v.pos.z - L.z);
    if (d < 260) cand.push([d, v]);
  }
  cand.sort((a, b) => a[0] - b[0]);
  voices.sirens.forEach((s, i) => {
    const v = cand[i] && cand[i][1];
    if (!v) { set(s.out.gain, 0, 0.15); s.v = null; return; }
    if (s.v !== v) { s.v = v; s.ph = Math.random() * 4; }
    s.ph += dt;
    const at = place(v.pos.x, 1, v.pos.z, 12, 320), spd = v.vel.length();
    let f;
    if (v.kind === "ems" || v.kind === "fire" || v.ems) f = (Math.floor(s.ph / 0.62) % 2 ? 770 : 960) * (v.kind === "fire" ? 0.8 : 1);   // hi-lo
    else if (at.d < 45 && spd > 8) { const k = (s.ph % 0.34) / 0.34; f = 750 + 850 * (k < 0.5 ? k * 2 : 2 - k * 2); }   // yelp up close
    else { const k = (s.ph % 4.6) / 4.6; f = 680 + 820 * (k < 0.45 ? Math.sin((k / 0.45) * Math.PI / 2) : Math.cos(((k - 0.45) / 0.55) * Math.PI / 2)); }   // wail
    // doppler from how fast it's coming at you
    const dx = v.pos.x - L.x, dz = v.pos.z - L.z, d = Math.hypot(dx, dz) || 1, vr = -(v.vel.x * dx + v.vel.z * dz) / d;
    f *= clamp(343 / (343 - clamp(vr, -40, 40)), 0.9, 1.12);
    set(s.o1.frequency, f, 0.015); set(s.o2.frequency, f, 0.015);
    set(s.out.gain, at.g * 0.3 * (v === car ? 0.55 : 1), 0.08); set(s.pn.pan, at.pan, 0.05);
  });
}
function updateAiEngines() {
  const cand = [];
  // parked cars someone drives, and (stage 15.2) friends' cars online, which used to be silent; a friend's car counts as
  // a little nearer, so it wins a voice over a stranger's at the same distance
  for (const list of [vehicles, remoteVehs || []]) for (const v of list) {
    if (v === car || v.isHeli || v.wreck || v.stored) continue;
    const spd = v.vel.length(); if (spd < 1) continue;
    const d = Math.hypot(v.pos.x - L.x, v.pos.z - L.z); if (d < 70) cand.push([list === vehicles ? d : d * 0.8, v, spd]);
  }
  cand.sort((a, b) => a[0] - b[0]);
  voices.ai.forEach((s, i) => {
    const c = cand[i];
    if (!c) { set(s.out.gain, 0, 0.2); s.v = null; return; }
    const [, v, spd] = c; s.v = v;
    const kind = engineKind(v), P = ENGINE[kind], r = clamp(spd / Math.max(1, (v.spec || {}).maxSpd || 50) * 1.4) * 0.6 + 0.1;
    if (s.cls !== kind) { s.cls = kind; s.o1.setPeriodicWave(A.waves[kind]); }
    const at = place(v.pos.x, 0.6, v.pos.z, 6, 90);
    set(s.o1.frequency, (P.f0 + (P.f1 - P.f0) * r) / 2, 0.05);
    set(s.lp.frequency, (P.c0 + (P.c1 - P.c0) * 0.4 * r) * (1 - 0.6 * at.far), 0.05);
    set(s.out.gain, at.g * 0.18, 0.1); set(s.pn.pan, at.pan, 0.05);
  });
}
function updateAmbience(dt) {
  const V = voices, inCar = session.mode === "drive" && car && !car.isBike;
  // rain on the street, or drumming on the roof when you're inside
  const rn = rainOn ? 0.55 + 0.45 * clamp(wet ?? 1) : 0;
  set(V.rain.out.gain, rn * (inCar ? 0.5 : 0.42), 0.6);
  set(V.rain.lp.frequency, inCar ? 1500 : 9000, 0.3);
  // wind: freefall and parachute, bikes and open speed, a little in cars
  let w = 0, ws = 0;
  if (session.mode === "foot" && player.air) { const a = player.air; ws = Math.hypot(a.vx || 0, a.vy || 0, a.vz || 0); w = clamp((ws - 6) / 50); }
  else if (session.mode === "drive" && car) { ws = car.vel.length(); w = car.isBike ? clamp(ws / 45) ** 2 * 0.6 : car.isHeli ? clamp(ws / 46) * 0.25 : clamp(ws / 70) ** 2 * 0.2; }
  set(V.wind.out.gain, w * 0.5, 0.15);
  set(V.wind.bp.frequency, 220 + ws * 13, 0.15);
  // traffic going past
  let tr = 0;
  if (traffic) for (const t of traffic) {
    if (t.mode === "off" || !t.pos) continue;
    const d = Math.hypot(t.pos.x - L.x, t.pos.z - L.z);
    if (d < 45) tr += clamp((t.speed || 0) / 14) * (1 - d / 45);
  }
  set(V.traffic.out.gain, clamp(tr / 3) * 0.32, 0.4);
  set(V.city.out.gain, 0.06 * (1 - 0.5 * clamp(nightF ?? 0)), 1);
}
// things worth a sound that the game doesn't announce: steps, doors, landings, stars, reloads…
function pollEvents(dt) {
  const B = A.bus, mode = session.mode;
  const stroke = Math.floor(SWIM.ph / Math.PI);
  if (player.swim && !E.swimming) waterSound(player.pos, "splash", 1, 0.65);
  else if (player.swim && stroke !== E.stroke && player.vel.length() > 0.5) waterSound(player.pos, "stroke", 0.48, 0.38);
  E.swimming = !!player.swim; E.stroke = stroke;
  // footsteps on the beat of the walk cycle
  if (mode === "foot" && !player.swim && !player.air && !(player.down > 0) && !player.tumble && player.animSpeed > 0.6) {
    const k = Math.floor(player.walkT / Math.PI);
    if (k !== E.walkK) oneShot(B.sfx, (A2, out, t, run, wt) => S.footstep(A2, out, t, run, wt), player.pos.x, player.pos.y, player.pos.z, { ref: 4, max: 40, args: [player.animSpeed > 4.5, rainOn ? wet ?? 1 : 0] });
    E.walkK = k;
  } else E.walkK = Math.floor((player.walkT || 0) / Math.PI);
  // jumping (not falls or bail-outs: only a jump you made)
  if (player.air && !E.wasAir && player.air.jump && player.air.vy > 3 && mode === "foot") oneShot(B.sfx, S.jump, player.pos.x, player.pos.y + 1, player.pos.z, { ref: 4, max: 30, tag: "jump" });
  // landing from a jump or fall
  if (player.air) E.airVy = player.air.vy || 0;
  else if (!player.swim && E.wasAir && mode === "foot") oneShot(B.sfx, (A2, out, t, h) => S.bodyThud(A2, out, t, h), player.pos.x, player.pos.y, player.pos.z, { ref: 4, max: 50, args: [clamp(-E.airVy / 15)] });
  E.wasAir = !!player.air;
  // rolling along the road after a bail-out
  const slams = player.tumble ? player.tumble.slams || 0 : 0;
  if (slams > E.slams) oneShot(B.sfx, (A2, out, t) => S.bodyThud(A2, out, t, 0.7), player.pos.x, player.pos.y, player.pos.z, { ref: 4, max: 50 });
  E.slams = slams;
  // doors and the engine starting
  if (mode !== E.mode && car && !car.isBoat) {
    const ax = car.pos.x, ay = car.pos.y + 1, az = car.pos.z, bike = car.isBike;
    if (!bike && mode === "enter") oneShot(B.veh, (A2, out, t) => S.door(A2, out, t, false), ax, ay, az, { ref: 4, max: 40 });
    if (!bike && (mode === "drive" && E.mode === "enter" || mode === "foot" && E.mode === "exit")) oneShot(B.veh, (A2, out, t) => S.door(A2, out, t, true), ax, ay, az, { ref: 4, max: 40 });
    if (!bike && mode === "exit") oneShot(B.veh, (A2, out, t) => S.door(A2, out, t, false), ax, ay, az, { ref: 4, max: 40 });
    if (mode === "drive" && !car.isHeli && E.mode !== "drive") { oneShot(B.veh, S.starter, ax, ay, az, { ref: 5, max: 40 }); resetGearbox(); }
    // stage 15.2: getting out switches the engine off (not after a wreck or WASTED, when it's already dead)
    if (E.mode === "drive" && mode !== "drive" && !car.isHeli && !car.wreck && overlayT <= 0) oneShot(B.veh, S.engineOff, ax, ay, az, { ref: 4, max: 40, key: "off", gap: 1 });
  }
  E.mode = mode;
  // stars and evading
  if (law.stars > E.stars && overlayT <= 0) oneShot(B.ui, (A2, out, t) => S.sting(A2, out, t, "star"), null, 0, 0);
  if (law.stars === 0 && E.stars > 0 && overlayT <= 0) oneShot(B.ui, (A2, out, t) => S.sting(A2, out, t, "evaded"), null, 0, 0);
  E.stars = law.stars;
  if (overlayT > 0 && E.overlay <= 0) oneShot(B.ui, (A2, out, t, k) => S.sting(A2, out, t, k), null, 0, 0, { args: [lastFate || "wasted"] });
  E.overlay = overlayT;
  // weapons: reload, switching, swinging a punch
  if (pl) {
    // R15.4: each gun reloads with its own string of sounds, timed to the reload motion (reload-sfx.js)
    const w = curW();
    if (pl.reloadT > 0 && !w.melee) {
      const len = pl.reloadLen && pl.reloadLen >= pl.reloadT ? pl.reloadLen : (w.reload || 1), k = Math.min(1, 1 - pl.reloadT / len);
      if (E.reload <= 0 || E.reloadW !== w.id) E.reloadK = -0.01;
      reloadStep(E.reloadK, k, w.id, (fn, args) => oneShot(B.sfx, fn, player.pos.x, player.pos.y + 1, player.pos.z, { ref: 3, max: 30, args, tag: "reload" }));
      E.reloadK = k; E.reloadW = w.id;
    }
    E.reload = pl.reloadT;
    if (pl.wi !== E.wi && E.wi != null) oneShot(B.sfx, (A2, out, t) => S.uiSound(A2, out, t, "switch"), null, 0, 0, { vol: 0.8 });
    E.wi = pl.wi;
    if (pl.atk && pl.atk.id !== E.atkId) { E.atkId = pl.atk.id; oneShot(B.sfx, (A2, out, t, h) => S.swing(A2, out, t, h), player.pos.x, player.pos.y + 1, player.pos.z, { ref: 3, max: 30, args: [pl.atk.kind === "upper" || pl.atk.kind === "bat"] }); }
  }
}
// stage 18.1: horn, traffic honks, air brakes, thunder, race countdown and finish, on-screen messages
function pollMore(dt) {
  const B = A.bus;
  // your horn
  const H = voices.horn, drive = session.mode === "drive" && car && !car.isHeli && !car.wreck && overlayT <= 0;
  const hk = drive ? voices.engine.cls : "";
  if (hk && hk !== H.kind) { H.kind = hk; const [f1, f2] = S.hornNotes(hk); H.o1.frequency.value = f1; H.o2.frequency.value = f2; }
  set(H.out.gain, drive && E.horn ? 0.3 : 0, 0.012);
  // traffic that has been stuck behind something for a moment honks now and then
  E.honkT -= dt;
  if ((E.scanT -= dt) <= 0) {
    E.scanT = 0.25;
    for (const t of traffic || []) {
      if (t.mode !== "ai") { t._honk = 0; continue; }
      const w = t.waitT || 0;
      if (w > 1.6 && !t._honk) {
        t._honk = 1;
        const d = Math.hypot(t.pos.x - L.x, t.pos.z - L.z);
        if (d < 45 && E.honkT <= 0 && Math.random() < 0.55) {
          E.honkT = 2.5;
          const kind = t.type && /bus|truck|fire/i.test(t.type.name || "") ? "diesel" : "car";
          oneShot(B.veh, (A2, out, tt, k, n) => S.horn(A2, out, tt, k, n), t.pos.x, 1, t.pos.z, { ref: 8, max: 90, args: [kind, Math.random() < 0.4 ? 2 : 1], tag: "honk" });
        }
      } else if (w < 0.2) t._honk = 0;
    }
  }
  // a truck or bus coming to a stop lets its air brakes go
  if (drive && voices.engine.cls === "diesel") {
    const spd = car.vel.length();
    if (E.brakeSpd > 4 && spd < 1.2 && playerInp.b) oneShot(B.veh, S.airBrake, car.pos.x, car.pos.y + 0.5, car.pos.z, { ref: 6, max: 60, key: "air", gap: 3 });
    if (spd > 4) E.brakeSpd = spd; else if (spd < 1.2) E.brakeSpd = 0;
  } else E.brakeSpd = 0;
  // thunder in the rain, every half a minute or so, from a random side and distance
  if (rainOn) {
    if ((E.thunderT -= dt) <= 0) {
      E.thunderT = 20 + Math.random() * 40;
      const a = Math.random() * Math.PI * 2, r = 120 + Math.random() * 600;
      oneShot(B.env, (A2, out, t, far) => S.thunder(A2, out, t, far), L.x + Math.sin(a) * r, 60, L.z + Math.cos(a) * r, { ref: 400, max: 2000, vol: 1.1, tag: "thunder" });
    }
  } else E.thunderT = 8 + Math.random() * 12;
  // race: a beep on each count, a higher one on GO, a fanfare at the finish
  const rp = race ? race.phase : null;
  if (rp === "count" || rp === "run") {
    const left = race.goAt != null && rtNow ? Math.ceil(race.goAt - rtNow()) : 9;
    if (rp === "count" && left >= 1 && left <= 3 && left !== E.count) { E.count = left; uiBeep("count"); }
    if (rp === "run" && E.racePhase === "count") uiBeep("go");
  } else E.count = 0;
  if (E.racePhase === "run" && (rp === "done" || rp === "post")) sfxSting(race.finishT ? "finish" : "lose");   // finished, or the race closed before you got there
  E.racePhase = rp;
  // a soft chime when an on-screen message appears (not for the radio's own station name)
  const el = ui.msgRef && ui.msgRef.current, txt = el ? el.textContent : "";
  if (txt !== E.msg) {
    if (txt && el.style.opacity === "1" && txt !== E.selfMsg && !(rp === "count" || rp === "run")) oneShot(B.ui, (A2, out, t) => S.uiSound(A2, out, t, "notify"), null, 0, 0, { key: "notify", gap: 0.8 });
    E.msg = txt;
  }
}
export function updateAudio(dt) {
  if (!A || A.ctx.state === "closed") return;
  if (hiddenMute()) { if (A.ctx.state === "running") A.ctx.suspend(); return; }
  if (A.ctx.state === "suspended" && E.unlocked) A.ctx.resume();
  pruneShots();
  dt = Math.min(0.1, dt || 0.016);
  const now = A.ctx.currentTime;
  applyVolumes(false);
  listen();
  // pause (solo menu or map): the world goes quiet; online the city keeps going, so only dip it
  const menu = !!(ui.menuOpenRef && ui.menuOpenRef.current);
  if (menu !== E.menu) { uiBeep(menu ? "open" : "close"); E.menu = menu; }
  if (mapOpen !== E.map) { uiBeep("map"); E.map = mapOpen; }
  const paused = (menu || mapOpen) && !online();
  set(A.bus.world.gain, paused ? 0 : menu || mapOpen ? 0.5 : 1, 0.12);
  set(A.bus.muffle.frequency, SWIM.under ? 440 : overlayT > 0 ? 700 : 20000, SWIM.under || overlayT > 0 ? 0.15 : 0.5);
  if (!paused) {
    pollEvents(dt);
    pollMore(dt);
    updateEngine(dt);
    updateRotors();
    updateSirens(now, dt);
    updateAiEngines();
    updateAmbience(dt);
  }
  updateMusic(dt);
  stats.frames++;
}

// ---------------- start / stop ----------------
function isTyping(t) { return t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable); }
export function init() {
  A = null; voices = null; shots = [];
  E = { mode: "foot", stars: 0, overlay: 0, reload: 0, wi: null, atkId: 0, walkK: 0, wasAir: false, airVy: 0, slams: 0, menu: false, map: false, unlocked: false,
    horn: false, honkT: 0, scanT: 0, brakeSpd: 0, thunderT: 12, count: 0, racePhase: null, msg: "", selfMsg: "" };
  music = { cur: null, chaseOn: false, calm: 0, skip: false, announce: false, duck: 1 };
  stats = { played: 0, dropped: 0, frames: 0, by: {}, sets: 0, skippedSets: 0 };
  if (typeof window === "undefined" || !window.addEventListener) return;
  const unlock = () => { if (unlockAudio()) E.unlocked = true; };
  on(window, "pointerdown", (e) => {
    unlock();
    // a click on anything clickable in the menus
    let el = e.target;
    for (let i = 0; el && i < 5; i++, el = el.parentElement) {
      if (el.tagName === "CANVAS") break;
      if (el.tagName === "BUTTON" || (el.style && el.style.cursor === "pointer") || (el.tagName === "INPUT" && el.type === "range")) { uiBeep("click"); break; }
    }
  }, true);
  on(window, "keydown", (e) => {
    unlock();
    if (e.repeat || isTyping(e.target) || (ui.menuOpenRef && ui.menuOpenRef.current)) return;
    const code = ((remapEv ? remapEv(e) : e) || {}).code;
    // 33.6: N opens the menu now, so the radio is . (next) and , (previous; SHIFT + . too). A custom radio key from
    // Settings > Controls still arrives as KeyN through the remap; a bare N press never changes the station.
    if ((e.code === "Period" || e.code === "Comma") && code === e.code) nextStation(e.code === "Comma" || e.shiftKey ? -1 : 1);
    else if (code === "KeyN" && e.code !== "KeyN") nextStation(e.shiftKey ? -1 : 1);
    if (code === "KeyH") E.horn = true;
  }, true);
  on(window, "keyup", (e) => { const code = ((remapEv ? remapEv(e) : e) || {}).code; if (code === "KeyH") E.horn = false; }, true);
  on(window, "blur", () => { E.horn = false; });
  if (typeof document !== "undefined" && document.addEventListener) on(document, "visibilitychange", () => { E.horn = false; if (A && !hiddenMute() && E.unlocked) A.ctx.resume(); });
}
export function stopAudio() {
  for (const [t, ev, fn, opt] of listeners) t.removeEventListener(ev, fn, opt);
  listeners = [];
  if (music && music.cur) { music.cur.stop(0); music.cur = null; }
  if (A) { try { A.ctx.close(); } catch (e) { /* closed */ } }
  A = null; voices = null;
}
// test helper: the bus volumes and loop levels right now
export function audioDebug() {
  if (!A) return null;
  const g = (n) => n.gain.value, V = voices;
  return {
    live: shots.length, shotStarts: shots.map((sh) => sh[2]), shotEnds: shots.map((sh) => sh[0]), now: A.ctx.currentTime, stats: { ...stats, by: { ...stats.by } }, master: g(A.bus.master), world: g(A.bus.world), music: g(A.bus.music), muffle: A.bus.muffle.frequency.value,
    engine: g(V.engine.out), engineHz: V.engine.f, engineKind: V.engine.cls, gear: V.engine.gear, rpm: V.engine.rpm, skid: g(V.skid.out),
    rotorA: g(V.rotorA.out), rotorB: g(V.rotorB.out), sirens: V.sirens.map((s) => g(s.out)), sirenKinds: V.sirens.map((s) => (s.v ? s.v.kind || "car" : null)), sirenGone: V.sirens.map((s) => !!s.v && !vehicles.includes(s.v) && !(remoteVehs || []).includes(s.v)), ai: V.ai.map((s) => g(s.out)), aiVeh: V.ai.map((s) => s.v),
    rain: g(V.rain.out), wind: g(V.wind.out), traffic: g(V.traffic.out), horn: g(V.horn.out), hornHz: V.horn.o1.frequency.value,
    song: music.cur ? { station: music.cur.station.id, title: music.cur.title, bar: music.cur.bar, chase: music.cur.chase } : null,
  };
}
// R20: a one-shot from a recipe of another module (grenades, knife: nade-sfx.js), placed and mixed like the rest
export function sfxRecipe(recipe, x, y, z, opts = {}) { return oneShot(A && A.bus.sfx, recipe, x, y, z, opts); }
