// R15.4 reload sounds: every gun reloads with its own string of mechanical sounds, timed to the reload
// motion in 35b-step-people.js (reloadTarget): the free hand's path and these cues share the same
// fractions of the reload. Like the rest of the game's audio, everything is generated with Web Audio,
// so there are no files and nothing copyrighted.
//
// 37-audio.js calls reloadStep(prevK, k, id, play) every frame while you reload; each cue whose moment
// falls between the two fractions plays once. Stopping a reload half way (a swap, a dive) simply stops
// the cues, so a cancelled reload never finishes its sounds.
import { noiseSrc } from "./audio-synth.js";

const rnd = (a, b) => a + Math.random() * (b - a);
function filt(A, type, f, q = 0.7) { const b = A.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
function env(g, t, peak, len, atk = 0.002) {
  const p = g.gain;
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(peak, t + atk);
  p.setTargetAtTime(0.0001, t + atk, Math.max(0.004, len / 5));
}
// filtered noise: scrapes, slides, rustles and the body of every click
function noise(A, out, t, { kind = "white", type = "bandpass", f = 2000, f2 = null, q = 1, peak = 0.5, len = 0.05, atk = 0.002 }) {
  const s = noiseSrc(A, kind), b = filt(A, type, f, q), g = A.ctx.createGain();
  g.gain.value = 0;
  if (f2 != null) b.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t + len);
  env(g, t, peak, len, atk);
  s.connect(b); b.connect(g); g.connect(out);
  s.start(t, Math.random() * 1.5); s.stop(t + len * 1.8 + 0.05);
}
// the ring of a small steel part: a few inharmonic partials that die fast
function ring(A, out, t, { f = 3200, peak = 0.2, len = 0.06, parts = [1, 2.31, 3.87] }) {
  parts.forEach((m, i) => {
    const o = A.ctx.createOscillator(), g = A.ctx.createGain();
    o.type = "sine"; o.frequency.value = f * m * rnd(0.985, 1.015); g.gain.value = 0;
    env(g, t, peak / (1 + i * 0.9), len / (1 + i * 0.5), 0.001);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + len * 2 + 0.05);
  });
}
// a low knock: the body of the gun taking a hit (a mag seating, a slide slamming home)
function knock(A, out, t, { f = 260, f2 = 120, peak = 0.5, len = 0.07 }) {
  const o = A.ctx.createOscillator(), g = A.ctx.createGain();
  o.type = "triangle"; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + len * 0.6);
  g.gain.value = 0; env(g, t, peak, len, 0.001);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + len * 2 + 0.05);
}

// ---------- the parts (each returns how long it rings) ----------
// a latch or catch: a bright tick with a little steel ring
function click(A, out, t, hi = 1, v = 1) {
  noise(A, out, t, { f: 3800 * hi, q: 3, peak: 0.55 * v, len: 0.018 });
  ring(A, out, t, { f: 2900 * hi, peak: 0.12 * v, len: 0.05 });
  return 0.12;
}
// metal sliding on metal (a mag out, a slide or bolt drawn back): a rising, gritty sweep with a catch at the end
function slide(A, out, t, { len = 0.12, f = 1400, f2 = 3600, v = 1, end = true } = {}) {
  noise(A, out, t, { f, f2, q: 2.2, peak: 0.28 * v, len, atk: len * 0.3 });
  noise(A, out, t, { kind: "pink", type: "highpass", f: 2500, peak: 0.12 * v, len: len * 0.8, atk: len * 0.25 });
  if (end) click(A, out, t + len * 0.9, 1.1, 0.7 * v);
  return len + 0.12;
}
// something seated hard: a knock in the body plus a sharp clack
function clack(A, out, t, { heavy = 1, v = 1 } = {}) {
  knock(A, out, t, { f: 300 / heavy, f2: 130 / heavy, peak: 0.55 * v, len: 0.08 * heavy });
  noise(A, out, t, { f: 2600, q: 1.6, peak: 0.6 * v, len: 0.03 });
  ring(A, out, t + 0.002, { f: 2100 / heavy, peak: 0.16 * v, len: 0.09 * heavy });
  return 0.25;
}
// a hand going to the belt pouch: cloth and nylon
function pouch(A, out, t, v = 1) {
  noise(A, out, t, { kind: "pink", type: "bandpass", f: 1300, f2: 900, q: 0.8, peak: 0.16 * v, len: 0.16, atk: 0.05 });
  noise(A, out, t + 0.09, { kind: "pink", type: "highpass", f: 3000, peak: 0.06 * v, len: 0.1, atk: 0.02 });   // velcro / snap
  return 0.32;
}
// an empty mag or spent cases hitting the ground (far quieter, a few bounces)
function drop(A, out, t, { cases = 0, v = 1 } = {}) {
  if (cases) for (let i = 0; i < cases; i++) {
    const at = t + 0.28 + rnd(0, 0.12) + i * 0.03;
    ring(A, out, at, { f: rnd(4200, 6400), peak: 0.07 * v, len: 0.12, parts: [1, 2.76] });
    ring(A, out, at + rnd(0.07, 0.12), { f: rnd(4200, 6400), peak: 0.03 * v, len: 0.08, parts: [1, 2.76] });
  } else {
    knock(A, out, t + 0.34, { f: 180, f2: 90, peak: 0.18 * v, len: 0.06 });
    noise(A, out, t + 0.34, { f: 1800, q: 1.2, peak: 0.12 * v, len: 0.04 });
    noise(A, out, t + 0.47, { f: 2200, q: 1.2, peak: 0.05 * v, len: 0.03 });
  }
  return 0.75;
}
// a shotgun shell pushed into the tube: brass on steel, then the spring pushing back
function shell(A, out, t, v = 1) {
  noise(A, out, t, { f: 1500, f2: 2600, q: 2, peak: 0.22 * v, len: 0.06, atk: 0.02 });
  click(A, out, t + 0.06, 0.8, 0.75 * v);
  ring(A, out, t + 0.06, { f: 1250, peak: 0.07 * v, len: 0.1, parts: [1, 1.9] });
  return 0.25;
}
// the pump or bolt worked: back (long scrape and catch) or forward (scrape and a heavy lock)
function pump(A, out, t, fwd, heavy = 1) {
  noise(A, out, t, { f: fwd ? 2400 : 1600, f2: fwd ? 1400 : 2800, q: 1.8, peak: 0.35, len: 0.07 * heavy, atk: 0.015 });
  knock(A, out, t + 0.06 * heavy, { f: fwd ? 230 : 180, f2: 100, peak: fwd ? 0.6 : 0.45, len: 0.09 * heavy });
  noise(A, out, t + 0.06 * heavy, { f: fwd ? 3000 : 2400, q: 1.4, peak: 0.55, len: 0.035 });
  ring(A, out, t + 0.06 * heavy, { f: fwd ? 1900 : 1500, peak: 0.15, len: 0.12 });
  return 0.3;
}
// the revolver: cylinder thrown open (ratchet spin) / slapped shut
function cylinder(A, out, t, close) {
  if (close) { clack(A, out, t, { heavy: 0.9, v: 0.9 }); return 0.3; }
  click(A, out, t, 0.9);
  for (let i = 0; i < 5; i++) click(A, out, t + 0.04 + i * 0.022, 1.25, 0.32 * (1 - i * 0.15));   // the cylinder spinning on its pawl
  return 0.3;
}
// the speed-loader's rounds dropping into the chambers
function loader(A, out, t) {
  for (let i = 0; i < 3; i++) ring(A, out, t + i * 0.015, { f: rnd(2600, 3400), peak: 0.08, len: 0.06 });
  noise(A, out, t, { f: 1900, q: 1.5, peak: 0.25, len: 0.05 });
  click(A, out, t + 0.07, 1, 0.6);
  return 0.25;
}
// a rocket slid into the tube: a long hollow scrape and a latch
function rocket(A, out, t) {
  noise(A, out, t, { kind: "pink", f: 700, f2: 1400, q: 1.2, peak: 0.25, len: 0.28, atk: 0.08 });
  knock(A, out, t + 0.3, { f: 150, f2: 70, peak: 0.55, len: 0.16 });
  click(A, out, t + 0.31, 0.7, 0.8);
  return 0.6;
}

// ---------- the cue lists (fraction of the reload, sound, arguments) ----------
// The fractions follow reloadTarget's path: mag guns take the mag out (0.1-0.18), go to the belt (0.38),
// bring a new one in (0.6-0.66), slap it (0.7) and rack (0.78-0.9).
const MAG = (o) => [
  [0.07, click, [1.05, 0.8]],                                   // mag release
  [0.1, slide, [{ len: 0.08 * o.big, f: 900, f2: 1900, v: 0.7, end: false }]],   // mag pulled out
  [0.18, drop, [{ v: o.drop }]],                                // empty mag falls
  [0.33, pouch, [0.9]],                                         // fresh mag from the pouch
  [0.6, slide, [{ len: 0.06 * o.big, f: 1100, f2: 2000, v: 0.7, end: false }]],   // into the well
  [0.66, clack, [{ heavy: o.big, v: 0.9 }]],                    // seated
  [0.7, clack, [{ heavy: o.big * 0.9, v: 0.55 }]],              // the palm slap
  [0.78, o.bolt ? pump : slide, o.bolt ? [false, o.big] : [{ len: 0.07, f: 1500, f2: 3800, v: 0.9 }]],   // slide / charging handle back
  [0.88, o.bolt ? pump : clack, o.bolt ? [true, o.big] : [{ heavy: 0.8, v: 1 }]],   // and home
];
export const RELOAD_CUES = {
  pistol: MAG({ big: 0.85, drop: 0.8 }),
  smg: MAG({ big: 1, drop: 0.9 }),
  rifle: MAG({ big: 1.15, drop: 1, bolt: true }),
  sniper: MAG({ big: 1.3, drop: 0.7, bolt: true }),
  shotgun: [
    ...[0, 1, 2, 3].flatMap((i) => [[0.03 + i * 0.2, pouch, [0.5]], [0.13 + i * 0.2, shell, [1 - i * 0.05]]]),
    [0.88, pump, [false, 1.2]],
    [0.94, pump, [true, 1.2]],
  ],
  revolver: [
    [0.1, cylinder, [false]],
    [0.22, drop, [{ cases: 6, v: 1 }]],    // ejector rod: six cases on the ground
    [0.4, pouch, [0.8]],
    [0.7, loader, []],
    [0.84, cylinder, [true]],
    [0.94, click, [0.8, 0.8]],             // hammer
  ],
  rpg: [
    [0.25, pouch, [1.2]],
    [0.52, rocket, []],
    [0.9, click, [0.7, 0.7]],
  ],
};
// Play every cue whose moment lies in (prevK, k]. play(fn, args) hands the recipe to the sound manager.
export function reloadStep(prevK, k, id, play) {
  const cues = RELOAD_CUES[id];
  if (!cues || k <= prevK) return 0;
  let n = 0;
  for (const [at, fn, args] of cues) if (at > prevK && at <= k) { play(fn, args); n++; }
  return n;
}
