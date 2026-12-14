// The soundtrack: original radio stations whose songs are composed on the fly (seeded, so a song
// always sounds the same for the same seed) and played with Web Audio synths. No recordings and no
// copyrighted music: every chord, beat and melody comes from the rules below.
// A "player" plays one song of one station into the music bus; the sound manager (37-audio.js) makes
// players, cross-fades them and calls tick() every frame.
import { noiseSrc } from "./audio-synth.js";

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
export function rng(seed) {
  // mulberry32: well mixed even for small neighbouring seeds (song 1, song 2, ...)
  let s = (seed >>> 0) + 0x6d2b79f5;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, a) => a[Math.floor(r() * a.length)];
const SCALE = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10] };
// semitone of scale degree d (any integer, wraps into octaves)
function deg(scale, d) { const n = scale.length, o = Math.floor(d / n); return scale[((d % n) + n) % n] + 12 * o; }
// chord on scale degree d: triad, 7th or 9th stacked in thirds inside the scale
function chord(scale, d, size = 3) { const out = []; for (let i = 0; i < size; i++) out.push(deg(scale, d + i * 2)); return out; }

// ---------- song titles (made-up words, original) ----------
const T1 = ["Chrome", "Midnight", "Velvet", "Neon", "Paper", "Static", "Golden", "Glass", "Low", "Electric", "Silver", "Slow", "Concrete", "Lucky", "Faded", "Second", "Cold", "Saturday", "Ocean", "Last"];
const T2 = ["Horizon", "Exit", "Signal", "Avenue", "Lights", "Motion", "Summer", "Rooftops", "Overpass", "Weather", "Engines", "Skyline", "Drift", "Static", "Heat", "Corners", "Rain", "Tide", "Hours", "Lanes"];
export function songTitle(seed) { const r = rng(seed * 7 + 3); return pick(r, T1) + " " + pick(r, T2); }

// ---------- stations ----------
// each station has a composer: seed -> song (tempo, key, chord loop, arrangement, patterns, sounds)
const P = (s) => s.split("").map((c) => (c === "x" ? 1 : c === "o" ? 0.55 : c === "-" ? 0.3 : 0));
function arrangement(r, parts) {
  // parts: [name, bars, layers] ... the song plays them in order
  const out = []; let at = 0;
  for (const [name, bars, L] of parts) { out.push({ name, at, bars, L: new Set(L.split(" ")) }); at += bars; }
  return { sections: out, total: at };
}
function motif(r, steps, density, rangeDeg) {
  const m = new Array(steps).fill(null);
  let d = 0;
  for (let i = 0; i < steps; i++) {
    if (r() < density * (i % 4 === 0 ? 1.6 : i % 2 === 0 ? 1 : 0.55)) {
      d = Math.max(-2, Math.min(rangeDeg, d + pick(r, [-2, -1, -1, 0, 1, 1, 2, 3, -3])));
      let len = 1; while (i + len < steps && len < 6 && r() < 0.45) len++;
      m[i] = { d, len };
    }
  }
  return m;
}
const COMPOSERS = {
  synthwave(seed) {
    const r = rng(seed);
    const prog = pick(r, [[0, 5, 2, 6], [0, 5, 3, 4], [0, 3, 5, 4], [5, 3, 0, 4], [0, 6, 5, 6]]);
    return { bpm: Math.round(92 + r() * 16), swing: 0.5, root: 45 + Math.floor(r() * 7), scale: SCALE.minor, prog, chordSize: 3,
      kick: P(pick(r, ["x...x...x...x...", "x.......x.x....."])), snare: P("....x.......x..."), hat: P(pick(r, ["x.x.x.x.x.x.x.x.", "-.x.-.x.-.x.-.x."])),
      bass: "pulse", chords: "pad", arp: true, lead: "lead", keys: false, pump: 0.45, rev: 0.32, lp: 20000, snareRev: true,
      motif: motif(r, 32, 0.34, 7), leadOct: 2, arpOct: 1,
      ...arrangement(r, [["intro", 4, "pad arp"], ["verse", 8, "kick hat bass pad arp"], ["chorus", 8, "kick snare hat bass pad lead"], ["verse", 8, "kick snare hat bass arp pad"],
        ["break", 4, "pad lead"], ["chorus", 8, "kick snare hat bass pad lead arp"], ["outro", 4, "pad arp"]]) };
  },
  lofi(seed) {
    const r = rng(seed);
    const prog = pick(r, [[1, 4, 0, 5], [0, 5, 1, 4], [3, 2, 1, 0], [5, 1, 4, 0], [0, 3, 1, 4]]);
    return { bpm: Math.round(74 + r() * 12), swing: 0.6, root: 48 + Math.floor(r() * 7), scale: pick(r, [SCALE.major, SCALE.dorian]), prog, chordSize: 4,
      kick: P(pick(r, ["x.....x...x.....", "x......x.x......", "x.....x..x..x..."])), snare: P("....x.......x..."), hat: P("x-x-x-x-x-x-x-x-"),
      bass: "round", chords: "keys", arp: false, lead: r() < 0.5 ? "bell" : null, keys: true, pump: 0, rev: 0.28, lp: 3200, crackle: true,
      motif: motif(r, 32, 0.22, 6), leadOct: 1,
      ...arrangement(r, [["intro", 4, "keys"], ["a", 8, "kick snare hat bass keys"], ["b", 8, "kick snare hat bass keys lead"], ["a", 8, "kick snare hat bass keys"],
        ["b", 8, "kick snare hat bass keys lead"], ["outro", 4, "keys bass"]]) };
  },
  house(seed) {
    const r = rng(seed);
    const prog = pick(r, [[0, 3, 5, 4], [0, 0, 5, 3], [5, 3, 0, 4], [0, 4, 5, 3]]);
    return { bpm: Math.round(121 + r() * 5), swing: 0.52, root: 45 + Math.floor(r() * 7), scale: pick(r, [SCALE.minor, SCALE.dorian]), prog, chordSize: 4,
      kick: P("x...x...x...x..."), snare: P("....x.......x..."), clap: true, hat: P("..x...x...x...x."), hat2: P("x-x-x-x-x-x-x-x-"),
      bass: "offbeat", chords: "stab", stabPat: P(pick(r, ["..x..x....x..x..", "...x..x...x....x", "..x...x...x...x."])), arp: false, lead: r() < 0.5 ? "pluck" : null, pump: 0.5, rev: 0.22, lp: 20000,
      motif: motif(r, 32, 0.3, 7), leadOct: 1,
      ...arrangement(r, [["intro", 8, "kick hat2"], ["build", 8, "kick hat hat2 bass"], ["drop", 8, "kick snare hat hat2 bass stab"], ["break", 4, "pad stab"],
        ["drop", 8, "kick snare hat hat2 bass stab lead pad"], ["outro", 8, "kick hat hat2 bass"]]) };
  },
  trap(seed) {
    const r = rng(seed);
    const prog = pick(r, [[0, 5, 3, 4], [0, 0, 5, 6], [0, 3, 0, 4], [5, 5, 0, 0]]);
    return { bpm: Math.round(136 + r() * 10), swing: 0.5, root: 43 + Math.floor(r() * 6), scale: SCALE.minor, prog, chordSize: 3, half: true,
      kick: P(pick(r, ["x......x..x.....", "x.....x...x..x..", "x......x.x......"])), snare: P("........x......."), hat: P("x.x.x.x.x.x.x.x."), rolls: true,
      bass: "808", chords: "pad", arp: false, lead: "bell", pump: 0, rev: 0.3, lp: 20000,
      motif: motif(r, 32, 0.2, 7), leadOct: 2,
      ...arrangement(r, [["intro", 4, "pad lead"], ["hook", 8, "kick snare hat bass pad lead"], ["verse", 8, "kick snare hat bass lead"], ["hook", 8, "kick snare hat bass pad lead"],
        ["outro", 4, "pad lead"]]) };
  },
  ambient(seed) {
    const r = rng(seed);
    const prog = pick(r, [[0, 3, 5, 4], [0, 5, 3, 1], [3, 0, 4, 5]]);
    return { bpm: Math.round(64 + r() * 10), swing: 0.5, root: 48 + Math.floor(r() * 7), scale: pick(r, [SCALE.major, SCALE.dorian]), prog, chordSize: 4,
      kick: P("x..............."), snare: P("................"), hat: P("......-.......-."),
      bass: "sub", chords: "pad", arp: false, lead: "bell", pump: 0, rev: 0.55, lp: 6000,
      motif: motif(r, 32, 0.13, 8), leadOct: 2,
      ...arrangement(r, [["a", 8, "pad lead"], ["b", 8, "pad bass lead hat"], ["c", 8, "pad bass kick hat lead"], ["d", 8, "pad lead"]]) };
  },
  dnb(seed, chase) {
    const r = rng(seed);
    const prog = pick(r, [[0, 5, 3, 4], [0, 0, 5, 6], [0, 6, 5, 4]]);
    return { bpm: chase ? 174 : Math.round(168 + r() * 6), swing: 0.5, root: 41 + Math.floor(r() * 6), scale: SCALE.minor, prog, chordSize: 3,
      kick: P(pick(r, ["x.........x.....", "x.........xx...."])), snare: P("....x.......x..."), ghost: P("..........-..-.."), hat: P("x.x.x.x.x.x.x.x."),
      bass: "reese", chords: "pad", arp: !!chase, lead: chase ? "pluck" : r() < 0.5 ? "pluck" : null, pump: 0.3, rev: 0.25, lp: 20000,
      motif: motif(r, 32, 0.3, 7), leadOct: 1, arpOct: 1,
      ...arrangement(r, chase
        ? [["chase", 16, "kick snare ghost hat bass pad arp"], ["chase2", 16, "kick snare ghost hat bass lead arp"], ["tension", 8, "hat bass pad arp"], ["chase3", 16, "kick snare ghost hat bass pad lead arp"]]
        : [["intro", 8, "pad hat"], ["drop", 16, "kick snare ghost hat bass pad"], ["break", 8, "pad lead"], ["drop", 16, "kick snare ghost hat bass lead"], ["outro", 4, "pad"]]) };
  },
  // rock-inspired: driving drums with a crash on the ones, picked bass in eighths, distorted power chords
  // (root + fifth + octave), palm-muted chugs in the verses, a singing lead guitar in the choruses
  rock(seed) {
    const r = rng(seed);
    const prog = pick(r, [[0, 5, 3, 4], [0, 3, 4, 3], [0, 6, 5, 4], [0, 4, 5, 3], [5, 3, 0, 4]]);
    return { bpm: Math.round(128 + r() * 24), swing: 0.5, root: 40 + Math.floor(r() * 5), scale: pick(r, [SCALE.minor, SCALE.dorian, SCALE.major]), prog, chordSize: 3,
      kick: P(pick(r, ["x.....x.x.......", "x.......x.x.....", "x.....x...x....."])), snare: P("....x.......x..."), hat: P("x.x.x.x.x.x.x.x."), crash: true,
      bass: "pick", chords: "guitar", chugPat: P(pick(r, ["x.x.x.x.x.x.x.x.", "xxx.xxx.xxx.xx.x", "x.xxx.xxx.xxx.x."])), arp: false, lead: "guitar", pump: 0, rev: 0.2, lp: 20000,
      motif: motif(r, 32, 0.32, 7), leadOct: 2,
      ...arrangement(r, [["intro", 4, "gtr crash"], ["verse", 8, "kick snare hat bass chug"], ["chorus", 8, "kick snare hat bass gtr lead crash"], ["verse", 8, "kick snare hat bass chug"],
        ["bridge", 4, "kick snare bass gtr"], ["chorus", 8, "kick snare hat bass gtr lead crash"], ["outro", 4, "gtr crash"]]) };
  },
};
export const STATIONS = [
  // the owner's three stations first (stage 18.2), then the four from stage 7. cfg.station is an index into
  // this list; DriftDistrict.jsx moves saved indexes from the old order (cfg ver 3)
  { id: "neon", name: "DRIFT FM", genre: "Electronic & synthwave", comp: "synthwave" },
  { id: "block", name: "DISTRICT BEATS", genre: "Hip-hop instrumentals", comp: "trap" },
  { id: "over", name: "OVERDRIVE RADIO", genre: "Rock", comp: "rock" },
  { id: "tide", name: "LOW TIDE RADIO", genre: "Lo-fi beats", comp: "lofi" },
  { id: "pulse", name: "PULSE 124", genre: "House", comp: "house" },
  { id: "after", name: "AFTERHOURS", genre: "Ambient chill", comp: "ambient" },
  { id: "red", name: "REDLINE", genre: "Drum & bass", comp: "dnb" },
];
export const CHASE = { id: "chase", name: "PURSUIT", genre: "Chase music", comp: "dnb" };

// ---------- instruments ----------
function g0(ctx, v = 0) { const g = ctx.createGain(); g.gain.value = v; return g; }
function adsr(p, t, peak, a, d, s, end, rel) {
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(peak, t + a);
  p.setTargetAtTime(peak * s, t + a, d / 3);
  p.setValueAtTime(peak * s, Math.max(t + a + 0.001, end));   // hold from here
  p.setTargetAtTime(0.0001, Math.max(t + a + 0.001, end), rel / 4);
}
function osc(ctx, type, f, det = 0) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; return o; }
function lp(ctx, f, q = 0.8) { const b = ctx.createBiquadFilter(); b.type = "lowpass"; b.frequency.value = f; b.Q.value = q; return b; }
function hit(A, out, t, type, f, len, peak, q = 0.8, kind = "white") {
  const s = noiseSrc(A, kind), b = A.ctx.createBiquadFilter(), g = g0(A.ctx);
  b.type = type; b.frequency.value = f; b.Q.value = q;
  adsr(g.gain, t, peak, 0.001, len, 0, t + 0.002, len);
  s.connect(b); b.connect(g); g.connect(out);
  s.start(t, Math.random() * 1.5); s.stop(t + len * 1.5 + 0.03);
}
const I = {
  kick(A, out, t, v) {
    const c = A.ctx, o = osc(c, "sine", 150), g = g0(c);
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    adsr(g.gain, t, 0.95 * v, 0.002, 0.35, 0, t + 0.003, 0.35);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.6);
    hit(A, out, t, "highpass", 3000, 0.008, 0.12 * v);
  },
  snare(A, out, t, v) {
    hit(A, out, t, "highpass", 1300, 0.16, 0.55 * v);
    const c = A.ctx, o = osc(c, "triangle", 210), g = g0(c);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
    adsr(g.gain, t, 0.4 * v, 0.001, 0.08, 0, t + 0.002, 0.08);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.2);
  },
  clap(A, out, t, v) { for (const dt of [0, 0.011, 0.023]) hit(A, out, t + dt, "bandpass", 1400, dt === 0.023 ? 0.14 : 0.012, 0.5 * v, 0.9); },
  hat(A, out, t, v, open) { hit(A, out, t, "highpass", 7600, open ? 0.2 : 0.035, (open ? 0.2 : 0.16) * v); },
  ghost(A, out, t, v) { hit(A, out, t, "bandpass", 1800, 0.05, 0.22 * v, 1.2); },
  // bass voices
  bass(A, out, t, m, dur, kind, v) {
    const c = A.ctx, f = mtof(m), g = g0(c);
    if (kind === "sub") {
      const o = osc(c, "sine", f); adsr(g.gain, t, 0.55 * v, 0.05, dur, 0.9, t + dur, 0.3);
      o.connect(g); o.start(t); o.stop(t + dur + 0.5);
    } else if (kind === "808") {
      const o = osc(c, "sine", f), sh = c.createWaveShaper();
      sh.curve = SAT; o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
      adsr(g.gain, t, 0.7 * v, 0.004, dur, 0.75, t + dur, 0.25);
      o.connect(sh); sh.connect(g); o.start(t); o.stop(t + dur + 0.4);
    } else if (kind === "pick") {   // picked electric bass: a rounded saw with a bright pick attack
      const b = lp(c, 700, 0.9), o = osc(c, "sawtooth", f), s = osc(c, "sine", f);
      b.frequency.setValueAtTime(1800, t); b.frequency.setTargetAtTime(600, t, 0.04);
      adsr(g.gain, t, 0.34 * v, 0.003, dur, 0.8, t + dur * 0.85, 0.05);
      o.connect(b); b.connect(g); s.connect(g); o.start(t); s.start(t); o.stop(t + dur + 0.2); s.stop(t + dur + 0.2);
    } else if (kind === "reese") {
      const b = lp(c, 620, 1.2);
      for (const det of [-14, 14]) { const o = osc(c, "sawtooth", f, det); o.connect(b); o.start(t); o.stop(t + dur + 0.3); }
      b.frequency.setValueAtTime(420, t); b.frequency.linearRampToValueAtTime(900, t + dur * 0.5); b.frequency.linearRampToValueAtTime(500, t + dur);
      adsr(g.gain, t, 0.32 * v, 0.01, dur, 0.9, t + dur, 0.15);
      const sub = osc(c, "sine", f / 2), gs = g0(c, 0.6); sub.connect(gs); gs.connect(g); sub.start(t); sub.stop(t + dur + 0.3);
      b.connect(g);
    } else {   // pulse / offbeat / round: a filtered saw (+ sine for weight)
      const b = lp(c, kind === "round" ? 500 : 900, kind === "round" ? 0.5 : 2);
      const o = osc(c, kind === "round" ? "triangle" : "sawtooth", f), s = osc(c, "sine", f);
      b.frequency.setValueAtTime(kind === "round" ? 900 : 2200, t); b.frequency.setTargetAtTime(kind === "round" ? 380 : 320, t, 0.06);
      adsr(g.gain, t, (kind === "round" ? 0.5 : 0.36) * v, 0.004, dur, 0.7, t + dur * 0.9, 0.06);
      o.connect(b); s.connect(g); b.connect(g); o.start(t); s.start(t); o.stop(t + dur + 0.2); s.stop(t + dur + 0.2);
    }
    g.connect(out);
  },
  pad(A, out, t, ms, dur, v, bright = 1400) {
    const c = A.ctx, b = lp(c, bright, 0.7), g = g0(c);
    for (const m of ms) for (const det of [-8, 8]) { const o = osc(c, "sawtooth", mtof(m), det); o.connect(b); o.start(t); o.stop(t + dur + 1.2); }
    adsr(g.gain, t, (0.07 / Math.sqrt(ms.length)) * 1.6 * v, Math.min(0.6, dur * 0.3), 0.5, 0.85, t + dur, 0.9);
    b.connect(g); g.connect(out);
  },
  keys(A, out, t, ms, dur, v) {   // a soft electric piano: sine + bell overtone, decaying
    const c = A.ctx, g = g0(c);
    for (const m of ms) {
      const f = mtof(m), o = osc(c, "sine", f, (Math.random() - 0.5) * 8), o2 = osc(c, "sine", f * 2.002), g2 = g0(c, 0.22);
      o.connect(g); o2.connect(g2); g2.connect(g);
      o.start(t); o2.start(t); o.stop(t + dur + 1.2); o2.stop(t + dur + 1.2);
    }
    adsr(g.gain, t, (0.16 / Math.sqrt(ms.length)) * v, 0.006, 1.1, 0.35, t + dur, 0.5);
    g.connect(out);
  },
  stab(A, out, t, ms, v) {
    const c = A.ctx, b = lp(c, 2400, 1.5), g = g0(c);
    b.frequency.setValueAtTime(3200, t); b.frequency.setTargetAtTime(900, t, 0.05);
    for (const m of ms) { const o = osc(c, "sawtooth", mtof(m)); o.connect(b); o.start(t); o.stop(t + 0.4); }
    adsr(g.gain, t, (0.16 / Math.sqrt(ms.length)) * v, 0.003, 0.15, 0, t + 0.004, 0.15);
    b.connect(g); g.connect(out);
  },
  pluck(A, out, t, m, dur, v) {
    const c = A.ctx, b = lp(c, 3500, 2), g = g0(c), o = osc(c, "square", mtof(m));
    b.frequency.setValueAtTime(4200, t); b.frequency.setTargetAtTime(500, t, 0.07);
    adsr(g.gain, t, 0.09 * v, 0.003, 0.25, 0.15, t + dur, 0.1);
    o.connect(b); b.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.4);
  },
  lead(A, out, t, m, dur, v) {
    const c = A.ctx, f = mtof(m), b = lp(c, 2600, 1), g = g0(c), vib = osc(c, "sine", 5.4), vg = g0(c, 6);
    vib.connect(vg);
    for (const [ty, det] of [["sawtooth", -5], ["square", 5]]) { const o = osc(c, ty, f, det); vg.connect(o.detune); o.connect(b); o.start(t); o.stop(t + dur + 0.5); }
    vib.start(t); vib.stop(t + dur + 0.5);
    adsr(g.gain, t, 0.075 * v, 0.02, 0.2, 0.8, t + dur, 0.18);
    b.connect(g); g.connect(out);
  },
  // a distorted guitar: two detuned saws per note through an overdrive, then a cabinet-like band
  // (no fizz above ~4.5 kHz, no mud below ~90 Hz). mute = a short palm-muted chug
  guitar(A, out, t, ms, dur, v, mute) {
    const c = A.ctx, sh = c.createWaveShaper(), pre = g0(c, 2.2), cab = lp(c, mute ? 1800 : 4200, 0.9), hp = c.createBiquadFilter(), g = g0(c);
    sh.curve = DRIVE; hp.type = "highpass"; hp.frequency.value = 90; hp.Q.value = 0.7;
    const len = mute ? Math.min(dur, 0.16) : dur;
    for (const m of ms) for (const det of [-7, 7]) { const o = osc(c, "sawtooth", mtof(m), det); o.connect(pre); o.start(t); o.stop(t + len + 0.4); }
    pre.connect(sh); sh.connect(hp); hp.connect(cab);
    adsr(g.gain, t, (mute ? 0.09 : 0.075) * v, 0.004, mute ? 0.08 : 0.6, mute ? 0 : 0.75, t + len, mute ? 0.05 : 0.25);
    cab.connect(g); g.connect(out);
  },
  crash(A, out, t, v) { hit(A, out, t, "highpass", 5200, 1.1, 0.16 * v, 0.6); hit(A, out, t, "bandpass", 3400, 0.5, 0.06 * v, 0.7); },
  bell(A, out, t, m, dur, v) {
    const c = A.ctx, f = mtof(m), g = g0(c), o = osc(c, "sine", f), mod = osc(c, "sine", f * 3.01), mg = g0(c, f * 0.9);
    mod.connect(mg); mg.connect(o.frequency);
    mg.gain.setValueAtTime(f * 1.2, t); mg.gain.setTargetAtTime(f * 0.1, t, 0.15);
    adsr(g.gain, t, 0.12 * v, 0.004, 1.4, 0.2, t + dur, 0.8);
    o.connect(g); g.connect(out); o.start(t); mod.start(t); o.stop(t + dur + 2); mod.stop(t + dur + 2);
  },
};
const DRIVE = (() => { const n = 512, a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; a[i] = Math.tanh(4 * x) / Math.tanh(4); } return a; })();
const SAT = (() => { const n = 256, a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; a[i] = Math.tanh(2.2 * x) / Math.tanh(2.2); } return a; })();
let crackleBuf = null;
function crackle(ctx) {
  if (crackleBuf) return crackleBuf;
  const n = ctx.sampleRate * 3, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * 0.012 + (Math.random() < 0.0007 ? (Math.random() * 2 - 1) * 0.6 : 0);
  return (crackleBuf = b);
}

// ---------- player ----------
// schedule this far ahead (s). The scheduler runs from the game's frames, so a frame that takes longer than this
// (a hitch while the city streams in as you move) used to leave notes in the past: they then all played at once, late
// and out of time. 0.5 s covers ordinary hitches, and a note whose time has already gone is skipped (fix Dec 14).
export const LOOK = 0.5;
export const musicStats = { skipped: 0 };
export function makePlayer(A, dest, revDest, station, seed, chase = false) {
  const c = A.ctx, song = COMPOSERS[station.comp](seed, chase);
  const out = g0(c, 0), tone = lp(c, song.lp, 0.5), drums = g0(c, 0.8), pump = g0(c, 1), rev = g0(c, song.rev);
  drums.connect(tone); pump.connect(tone); tone.connect(out); out.connect(dest); tone.connect(rev); rev.connect(revDest);
  const extra = [];
  if (song.crackle) { const s = c.createBufferSource(); s.buffer = crackle(c); s.loop = true; const g = g0(c, 0.9); s.connect(g); g.connect(out); s.start(); extra.push(s); }
  const stepDur = (60 / song.bpm) / 4 * (song.half ? 1 : 1);
  const pl = {
    station, seed, chase, song, title: chase ? "Pursuit" : songTitle(seed), out,
    bar: 0, step: 0, next: c.currentTime + 0.08, done: false, dead: false,
    fade(to, sec) { const p = out.gain, t = c.currentTime; p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(to, t + sec); },
    stop(after = 0) {
      const t = c.currentTime + after;
      pl.dead = true;
      for (const s of extra) try { s.stop(t); } catch (e) { /* stopped */ }
      setTimeout(() => { try { out.disconnect(); rev.disconnect(); } catch (e) { /* gone */ } }, (after + 2.5) * 1000);
    },
    tick(now) {
      if (pl.dead) return;
      if (pl.next < now - 0.25) pl.next = now + 0.05;   // we fell behind (tab was hidden): pick up from here
      let n = 0;
      while (pl.next < now + LOOK && !pl.done && n++ < 96) {
        const sw = pl.step % 2 ? (song.swing - 0.5) * 2 * stepDur : 0;
        if (pl.next + sw >= now) playStep(A, pl, pl.bar, pl.step, pl.next + sw, stepDur, drums, pump);
        else musicStats.skipped++;   // its moment has passed: keep the beat rather than play it late
        pl.next += stepDur;
        if (++pl.step >= 16) { pl.step = 0; if (++pl.bar >= song.total) pl.done = true; }
      }
    },
  };
  return pl;
}
function sectionAt(song, bar) { let s = song.sections[0]; for (const x of song.sections) if (bar >= x.at) s = x; return s; }
function playStep(A, pl, bar, st, t, sd, drums, pump) {
  const S = pl.song, sec = sectionAt(S, bar), L = sec.L, barIn = bar - sec.at;
  const chordDeg = S.prog[bar % S.prog.length], root = S.root;
  const ch = chord(S.scale, chordDeg, S.chordSize).map((x) => x + root);
  const fill = barIn === sec.bars - 1 && st >= 12;   // last beat of a section: drum fill
  const nextSec = sectionAt(S, bar + 1);
  // ---- drums
  if (L.has("kick") && S.kick[st] && !(fill && st > 13)) {
    I.kick(A, drums, t, S.kick[st]);
    if (S.pump) { const p = pump.gain; p.cancelScheduledValues(t); p.setValueAtTime(1 - S.pump, t); p.linearRampToValueAtTime(1, t + sd * 3); }
  }
  if (L.has("snare") && (S.snare[st] || (fill && st % 2 === 0 && nextSec !== sec))) (S.clap ? I.clap : I.snare)(A, drums, t, fill ? 0.6 + (st - 12) * 0.1 : 1);
  if (L.has("ghost") && S.ghost && S.ghost[st]) I.ghost(A, drums, t, S.ghost[st] * 2);
  if (L.has("hat") && S.hat[st]) {
    I.hat(A, drums, t, S.hat[st], S.hat === S.hat2 ? false : st % 4 === 2 && !!S.hat2);
    if (S.rolls && st % 4 === 3 && ((bar * 7 + st) % 5 === 0)) for (let k = 1; k < 3; k++) I.hat(A, drums, t + (sd * k) / 3, 0.5);
  }
  if (L.has("hat2") && S.hat2 && S.hat2[st]) I.hat(A, drums, t, S.hat2[st] * 0.8, false);
  if (L.has("crash") && S.crash && st === 0 && (barIn === 0 || barIn % 4 === 0)) I.crash(A, drums, t, barIn === 0 ? 1 : 0.6);
  // ---- bass
  if (L.has("bass")) {
    const b = ch[0] - 12;
    if (S.bass === "pulse" && st % 2 === 0) I.bass(A, pump, t, b + (st % 4 === 2 ? 12 : 0), sd * 1.6, "pulse", 1);
    else if (S.bass === "offbeat" && st % 4 === 2) I.bass(A, pump, t, b + (st === 10 && bar % 2 ? 7 : 0), sd * 1.5, "pulse", 1);
    else if (S.bass === "round" && (st === 0 || st === 10 || (st === 6 && bar % 2))) I.bass(A, pump, t, b + (st === 10 ? 7 : 0), sd * (st === 0 ? 5 : 3), "round", 1);
    else if (S.bass === "808" && S.kick[st]) I.bass(A, pump, t, b - (bar % 4 === 3 && st > 8 ? 2 : 0), sd * 5, "808", 1);
    else if (S.bass === "reese" && (st === 0 || st === 10)) I.bass(A, pump, t, b - 12 + 12, sd * (st === 0 ? 10 : 6), "reese", 1);
    else if (S.bass === "sub" && st === 0) I.bass(A, pump, t, b - 12, sd * 16, "sub", 1);
    else if (S.bass === "pick" && st % 2 === 0) I.bass(A, pump, t, b, sd * 1.8, "pick", st % 4 === 0 ? 1 : 0.8);
  }
  // ---- chords
  if (st === 0 && L.has("pad")) I.pad(A, pump, t, ch, sd * 16 * (S.half ? 1 : 1), 1, S.chords === "pad" && S.lp < 5000 ? 900 : 1500);
  if (L.has("keys") && S.chords === "keys" && (st === 0 || (st === 7 && bar % 2) || (st === 10 && !(bar % 2)))) I.keys(A, pump, t, ch.map((x) => x + 12), sd * (st === 0 ? 6 : 3), st === 0 ? 1 : 0.7);
  if (L.has("stab") && S.stabPat && S.stabPat[st]) I.stab(A, pump, t, ch.map((x) => x + 12), 1);
  // power chords: root, fifth, octave (a fifth stays a fifth in any scale here: degree +4)
  if (S.chords === "guitar") {
    const pr = [ch[0], root + deg(S.scale, chordDeg + 4), ch[0] + 12];
    if (L.has("gtr") && (st === 0 || st === 6 || st === 10)) I.guitar(A, pump, t, pr, sd * (st === 0 ? 6 : 4), st === 0 ? 1 : 0.8, false);
    if (L.has("chug") && S.chugPat[st]) I.guitar(A, pump, t, pr.slice(0, 2), sd, S.chugPat[st], true);
  }
  // ---- arpeggio: up through the chord, two octaves
  if (L.has("arp") && S.arp && st % 1 === 0) {
    const seq = [0, 1, 2, 3, 2, 1];
    const k = seq[(st + bar * 16) % seq.length], m = ch[k % ch.length] + 12 * ((S.arpOct || 1) + (k >= ch.length ? 1 : 0));
    I.pluck(A, pump, t, m, sd * 0.9, 0.55);
  }
  // ---- melody: the song's motif over the current chord (repeats every two bars, an octave up in the second half of a section)
  if (L.has("lead") && S.lead) {
    const n = S.motif[(bar % 2) * 16 + st];
    if (n) {
      const m = root + deg(S.scale, chordDeg + n.d) + 12 * (S.leadOct + (barIn >= sec.bars / 2 && sec.bars >= 8 && S.lead !== "bell" ? 0 : 0));
      if (S.lead === "guitar") I.guitar(A, pump, t, [m], sd * n.len, 0.7, false);
      else I[S.lead](A, pump, t, m, sd * n.len, 1);
    }
  }
}
