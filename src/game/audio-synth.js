// Sound recipes for the sound manager (37-audio.js). Every sound in the game is generated here with
// the Web Audio API: no audio files, nothing to download, nothing copyrighted.
// A recipe gets the audio context `A` ({ ctx, noise }), a start time and the node to play into,
// and returns how long it lasts. The manager wires the output (volume, stereo side, distance muffle).

// ---------- small helpers ----------
export function noiseBuffers(ctx) {
  const n = Math.floor(ctx.sampleRate * 2);
  const mk = () => ctx.createBuffer(1, n, ctx.sampleRate);
  const white = mk(), pink = mk(), brown = mk();
  const w = white.getChannelData(0), p = pink.getChannelData(0), b = brown.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  for (let i = 0; i < n; i++) {
    const r = Math.random() * 2 - 1;
    w[i] = r;
    // Paul Kellet's pink noise filter
    b0 = 0.99886 * b0 + r * 0.0555179; b1 = 0.99332 * b1 + r * 0.0750759; b2 = 0.969 * b2 + r * 0.153852;
    b3 = 0.8665 * b3 + r * 0.3104856; b4 = 0.55 * b4 + r * 0.5329522; b5 = -0.7616 * b5 - r * 0.016898;
    p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + r * 0.5362) * 0.11; b6 = r * 0.115926;
    last = (last + 0.02 * r) / 1.02; b[i] = last * 3.5;
  }
  // smooth the loop point so looping noise never clicks
  for (const d of [w, p, b]) for (let i = 0; i < 256; i++) { const k = i / 256; d[n - 256 + i] = d[n - 256 + i] * (1 - k) + d[i] * k; }
  return { white, pink, brown };
}
// a reverb tail: stereo decaying noise with a few early reflections (a street between buildings)
export function impulse(ctx, sec = 1.7, decay = 3.2) {
  const n = Math.floor(ctx.sampleRate * sec), buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay) * 0.6;
    for (const ms of [11, 23, 37, 53, 71]) { const i = Math.floor((ms + c * 3) * ctx.sampleRate / 1000); if (i < n) d[i] += 0.5 * (c ? -1 : 1) * (1 - ms / 90); }
  }
  return buf;
}
export function noiseSrc(A, kind = "white", loop = false) {
  const s = A.ctx.createBufferSource();
  s.buffer = A.noise[kind];
  s.loop = loop;
  if (!loop) s.loopStart = 0;
  return s;
}
function filt(A, type, f, q = 0.7) { const b = A.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
function gainN(A, v = 0) { const g = A.ctx.createGain(); g.gain.value = v; return g; }
// percussive envelope: quick rise to `peak`, exponential fall to silence over `len`
function env(g, t, peak, len, atk = 0.002) {
  const p = g.gain;
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(peak, t + atk);
  p.setTargetAtTime(0.0001, t + atk, Math.max(0.005, len / 5));
}
// play a burst of noise through a filter
function burst(A, out, t, { kind = "white", type = "lowpass", f = 2000, f2 = null, q = 0.7, peak = 1, len = 0.2, atk = 0.002, off = 0 }) {
  const s = noiseSrc(A, kind), b = filt(A, type, f, q), g = gainN(A);
  if (f2 != null) b.frequency.setTargetAtTime(f2, t, len / 3);
  env(g, t, peak, len, atk);
  s.connect(b); b.connect(g); g.connect(out);
  s.start(t, off || Math.random() * 1.5); s.stop(t + len * 1.6 + 0.05);
  return s;
}
// a sine/triangle "thump" that drops in pitch (kicks, body hits, explosions)
function thump(A, out, t, { f = 120, f2 = 45, peak = 1, len = 0.25, drop = 0.06, type = "sine", atk = 0.002 }) {
  const o = A.ctx.createOscillator(), g = gainN(A);
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + drop);
  env(g, t, peak, len, atk);
  o.connect(g); g.connect(out);
  o.start(t); o.stop(t + len * 1.6 + 0.05);
  return o;
}
function tone(A, out, t, { f = 880, f2 = null, type = "sine", peak = 0.3, len = 0.12, atk = 0.004, glide = 0.05 }) {
  const o = A.ctx.createOscillator(), g = gainN(A);
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + glide);
  env(g, t, peak, len, atk);
  o.connect(g); g.connect(out);
  o.start(t); o.stop(t + len * 1.6 + 0.05);
  return o;
}
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- weapons ----------
const GUN = {
  pistol:   { lp: 1700, len: 0.17, th: 150, tl: 0.12, peak: 0.95, crack: 0.25 },
  revolver: { lp: 1300, len: 0.3, th: 110, tl: 0.18, peak: 1.15, crack: 0.3 },
  smg:      { lp: 2300, len: 0.09, th: 170, tl: 0.07, peak: 0.7, crack: 0.2 },
  rifle:    { lp: 2700, len: 0.15, th: 125, tl: 0.11, peak: 0.95, crack: 0.5 },
  shotgun:  { lp: 1100, len: 0.42, th: 80, tl: 0.25, peak: 1.35, crack: 0.15 },
  sniper:   { lp: 2900, len: 0.6, th: 90, tl: 0.3, peak: 1.4, crack: 0.7 },
  minigun:  { lp: 1900, len: 0.07, th: 160, tl: 0.06, peak: 0.55, crack: 0.15 },
};
export function gunshot(A, out, t, kind = "pistol", far = 0) {
  const g = GUN[kind] || GUN.pistol;
  if (g.crack && far < 0.6) burst(A, out, t, { type: "highpass", f: 2600, peak: g.crack * (1 - far), len: 0.012 });
  burst(A, out, t, { f: g.lp * rnd(0.9, 1.1), f2: g.lp * 0.35, peak: g.peak, len: g.len });
  burst(A, out, t + 0.004, { kind: "brown", f: 500, peak: g.peak * 0.7, len: g.len * 1.4 });
  thump(A, out, t, { f: g.th, f2: g.th * 0.4, peak: g.peak * 0.9, len: g.tl });
  return g.len + 0.2;
}
export function rocketLaunch(A, out, t) {
  burst(A, out, t, { f: 900, f2: 300, peak: 1, len: 0.3 });
  burst(A, out, t + 0.03, { type: "bandpass", f: 1400, f2: 500, q: 1.5, peak: 0.6, len: 0.9, atk: 0.05 });
  thump(A, out, t, { f: 90, f2: 40, peak: 0.8, len: 0.25 });
  return 1.2;
}
export function reloadClick(A, out, t, stage) {
  burst(A, out, t, { type: "bandpass", f: stage ? 2600 : 1800, q: 4, peak: 0.5, len: 0.03 });
  burst(A, out, t + 0.05, { type: "bandpass", f: stage ? 3400 : 2200, q: 5, peak: 0.35, len: 0.025 });
  return 0.15;
}
// ---------- explosions, crashes ----------
export function explosion(A, out, t, power = 1, far = 0) {
  const p = Math.min(1.6, power);
  burst(A, out, t, { kind: "brown", f: 1800 * (1 - far * 0.6), f2: 140, peak: 1.3 * p, len: 2.2 });
  burst(A, out, t, { f: 3200 * (1 - far * 0.7), f2: 300, peak: 0.9 * p, len: 0.6 });
  thump(A, out, t, { f: 75, f2: 26, peak: 1.4 * p, len: 0.9, drop: 0.5 });
  if (far < 0.7) for (let i = 0; i < 9; i++)   // debris and crackle
    burst(A, out, t + rnd(0.08, 1.3), { type: "bandpass", f: rnd(1500, 4500), q: 3, peak: rnd(0.08, 0.25) * p, len: rnd(0.02, 0.06) });
  return 2.8;
}
export function crash(A, out, t, amount = 10) {
  const k = Math.min(1, amount / 30);
  thump(A, out, t, { f: 110, f2: 38, peak: 0.6 + 0.8 * k, len: 0.3 });
  burst(A, out, t, { f: 1400 + 1800 * k, f2: 300, peak: 0.5 + 0.7 * k, len: 0.25 + 0.3 * k });
  const pings = 2 + Math.round(3 * k);   // bent metal ringing
  for (let i = 0; i < pings; i++)
    burst(A, out, t + rnd(0, 0.05), { type: "bandpass", f: rnd(1200, 4800), q: 18, peak: rnd(0.4, 0.9) * (0.4 + k), len: rnd(0.15, 0.45) });
  if (amount > 14) for (let i = 0; i < 7; i++)   // glass
    burst(A, out, t + rnd(0.02, 0.35), { type: "highpass", f: rnd(4000, 7500), peak: rnd(0.08, 0.2), len: rnd(0.02, 0.08) });
  return 1;
}
// stage 15.5: a car window shattering: a sharp crack, then a shower of glass bits tinkling down
export function glassShatter(A, out, t, size = 0.4, far = 0) {
  const k = Math.min(1, 0.45 + size);
  burst(A, out, t, { type: "highpass", f: 2600, peak: 0.9 * k, len: 0.07 });
  burst(A, out, t, { type: "bandpass", f: 3600 * (1 - far * 0.5), q: 1.2, peak: 0.6 * k, len: 0.22 });
  const bits = Math.round(8 + 8 * k);
  for (let i = 0; i < bits; i++)
    burst(A, out, t + rnd(0.03, 0.55), { type: "bandpass", f: rnd(4200, 8500), q: rnd(8, 20), peak: rnd(0.08, 0.28) * k, len: rnd(0.02, 0.07) });
  return 0.8;
}
export function bodyThud(A, out, t, hard = 0.5) {
  thump(A, out, t, { f: 95, f2: 45, peak: 0.5 + 0.6 * hard, len: 0.18 });
  burst(A, out, t, { f: 700, peak: 0.35 + 0.4 * hard, len: 0.08 });
  return 0.35;
}
// ---------- people ----------
export function punch(A, out, t, heavy = false, bat = false) {
  if (bat) {
    burst(A, out, t, { type: "bandpass", f: 1900, q: 3, peak: 0.8, len: 0.07 });
    thump(A, out, t, { f: 180, f2: 70, peak: 0.7, len: 0.12 });
    return 0.3;
  }
  thump(A, out, t, { f: heavy ? 130 : 160, f2: heavy ? 55 : 75, peak: heavy ? 1 : 0.75, len: heavy ? 0.16 : 0.11 });
  burst(A, out, t, { f: heavy ? 900 : 1300, peak: heavy ? 0.7 : 0.5, len: 0.06 });
  burst(A, out, t, { type: "highpass", f: 3000, peak: 0.15, len: 0.015 });
  return 0.3;
}
export function swing(A, out, t, heavy = false) {
  burst(A, out, t, { kind: "pink", type: "bandpass", f: 500, f2: 1800, q: 1.4, peak: heavy ? 0.45 : 0.3, len: 0.2, atk: 0.07 });
  return 0.35;
}
export function footstep(A, out, t, run = false, wet = 0) {
  // a soft sole on pavement: a low, rounded heel thud and a muffled scuff with a gentle attack
  // (the old version was a short bright click, which sounded like sticks)
  const pk = run ? 0.24 : 0.15;
  thump(A, out, t, { f: rnd(100, 125), f2: 55, peak: pk, len: 0.08, drop: 0.05, atk: 0.006 });
  burst(A, out, t + 0.004, { kind: "pink", type: "lowpass", f: rnd(520, 720), q: 0.5, peak: pk * 0.55, len: run ? 0.07 : 0.06, atk: 0.008 });
  burst(A, out, t + 0.03, { kind: "pink", type: "bandpass", f: rnd(300, 420), q: 0.8, peak: pk * 0.25, len: 0.05, atk: 0.01 });
  if (wet > 0.2) burst(A, out, t + 0.012, { kind: "pink", type: "bandpass", f: 1600, q: 0.9, peak: pk * 0.5 * wet, len: 0.1, atk: 0.01 });
  return 0.2;
}
// ---------- vehicles (one-shots) ----------
export function door(A, out, t, close) {
  if (close) {
    thump(A, out, t, { f: 85, f2: 50, peak: 0.7, len: 0.14 });
    burst(A, out, t, { f: 700, peak: 0.5, len: 0.1 });
    burst(A, out, t + 0.02, { type: "bandpass", f: 2600, q: 6, peak: 0.25, len: 0.03 });
  } else {
    burst(A, out, t, { type: "bandpass", f: 2200, q: 6, peak: 0.35, len: 0.025 });
    burst(A, out, t + 0.06, { type: "bandpass", f: 1500, q: 3, peak: 0.25, len: 0.05 });
  }
  return 0.3;
}
export function starter(A, out, t) {
  // starter motor cranking, then the engine catches (the engine loop fades in on top)
  for (let i = 0; i < 5; i++) burst(A, out, t + i * 0.085, { kind: "brown", f: 600, peak: 0.55, len: 0.07 });
  thump(A, out, t + 0.45, { f: 70, f2: 40, peak: 0.6, len: 0.3, type: "triangle" });
  return 0.9;
}
// stage 15.2: exhaust pops when a sporty engine shifts up or lifts off at high revs (deep = muscle car, lower and
// fatter), a soft gearbox clunk on a shift, and the engine switching off when you get out (then hot metal ticking)
export function exhaustPop(A, out, t, n = 2, deep = 0) {
  let at = t;
  for (let i = 0; i < n; i++) {
    thump(A, out, at, { f: 150 - 60 * deep, f2: 50, peak: rnd(0.3, 0.55), len: 0.06 });
    burst(A, out, at, { kind: "brown", type: "bandpass", f: rnd(550, 950) * (1 - 0.35 * deep), q: 1.3, peak: rnd(0.45, 0.75), len: rnd(0.03, 0.06) });
    at += rnd(0.045, 0.1);
  }
  return at - t + 0.12;
}
export function gearClunk(A, out, t) {
  burst(A, out, t, { type: "bandpass", f: 900, q: 3, peak: 0.18, len: 0.03 });
  thump(A, out, t, { f: 130, f2: 80, peak: 0.12, len: 0.05 });
  return 0.1;
}
export function engineOff(A, out, t) {
  thump(A, out, t, { f: 55, f2: 28, peak: 0.45, len: 0.4, type: "triangle", drop: 0.3 });
  burst(A, out, t + 0.02, { kind: "brown", f: 380, peak: 0.28, len: 0.3 });
  let at = t + 1;
  for (let i = 0; i < 3; i++) { burst(A, out, at, { type: "bandpass", f: rnd(3600, 5200), q: 22, peak: 0.07, len: 0.05 }); at += rnd(0.5, 0.9); }
  return at - t + 0.1;
}
// ---------- HUD stings ----------
export function sting(A, out, t, kind) {
  if (kind === "wasted") {
    thump(A, out, t, { f: 60, f2: 30, peak: 1, len: 1.4, drop: 0.8 });
    tone(A, out, t, { f: 220, f2: 110, type: "sawtooth", peak: 0.12, len: 1.8, glide: 1.4 });
    tone(A, out, t, { f: 261.6, f2: 130.8, type: "sawtooth", peak: 0.09, len: 1.8, glide: 1.4 });
    return 2.2;
  }
  if (kind === "busted") {
    for (let i = 0; i < 4; i++) tone(A, out, t + i * 0.22, { f: i % 2 ? 660 : 880, type: "square", peak: 0.1, len: 0.2 });
    thump(A, out, t, { f: 80, f2: 40, peak: 0.6, len: 0.5 });
    return 1.3;
  }
  if (kind === "star") {   // radio chirp: you're wanted
    tone(A, out, t, { f: 1600, type: "square", peak: 0.06, len: 0.06 });
    tone(A, out, t + 0.09, { f: 1200, type: "square", peak: 0.06, len: 0.08 });
    burst(A, out, t + 0.18, { type: "bandpass", f: 1800, q: 2, peak: 0.12, len: 0.08 });
    return 0.4;
  }
  if (kind === "evaded") {
    [523.3, 659.3, 784].forEach((f, i) => tone(A, out, t + i * 0.09, { f, type: "triangle", peak: 0.16, len: 0.35 }));
    return 0.8;
  }
  if (kind === "finish") {   // finishing a race or activity: a short bright fanfare
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(A, out, t + i * 0.1, { f, type: "triangle", peak: 0.15, len: i === 3 ? 0.9 : 0.25 }));
    [523.3, 659.3, 784].forEach((f) => tone(A, out, t + 0.4, { f, type: "sine", peak: 0.06, len: 1.0, atk: 0.03 }));
    return 1.6;
  }
  if (kind === "lose") {     // finished, but not first
    [659.3, 587.3, 523.3].forEach((f, i) => tone(A, out, t + i * 0.14, { f, type: "triangle", peak: 0.13, len: 0.35 }));
    return 1.0;
  }
  if (kind === "radio") {   // tuning between stations
    burst(A, out, t, { type: "bandpass", f: rnd(800, 2400), f2: rnd(600, 3000), q: 2, peak: 0.25, len: 0.28, atk: 0.02 });
    return 0.45;
  }
  return 0;
}
// ---------- the wrestling ring ----------
export function ring(A, out, t, kind) {
  const bell = (t0) => {   // a boxing-style bell: bright strike with inharmonic partials
    tone(A, out, t0, { f: 1175, type: "triangle", peak: 0.32, len: 1.3 });
    tone(A, out, t0, { f: 1175 * 2.76, type: "sine", peak: 0.09, len: 0.7 });
    tone(A, out, t0, { f: 1175 * 5.4, type: "sine", peak: 0.04, len: 0.35 });
    burst(A, out, t0, { type: "highpass", f: 4000, peak: 0.12, len: 0.02 });
  };
  if (kind === "bell") { bell(t); return 1.5; }
  if (kind === "bell3") { for (let i = 0; i < 3; i++) bell(t + i * 0.32); return 2.2; }
  if (kind === "slam") {   // a body hitting the canvas: deep boom, the ring boards and a rope rattle
    thump(A, out, t, { f: 75, f2: 38, peak: 1.2, len: 0.42, drop: 0.12 });
    burst(A, out, t, { f: 520, peak: 0.8, len: 0.16 });
    burst(A, out, t + 0.02, { type: "bandpass", f: 2300, q: 4, peak: 0.14, len: 0.2 });
    return 0.6;
  }
  if (kind === "rope") {   // bouncing off the ropes: a low twang and the cables creaking
    tone(A, out, t, { f: 98, type: "triangle", peak: 0.3, len: 0.32 });
    burst(A, out, t, { type: "bandpass", f: 1900, q: 5, peak: 0.12, len: 0.14 });
    return 0.4;
  }
  if (kind === "count") {   // the referee's hand slapping the canvas
    thump(A, out, t, { f: 140, f2: 70, peak: 0.7, len: 0.1 });
    burst(A, out, t, { type: "bandpass", f: 1500, q: 1.2, peak: 0.55, len: 0.05 });
    return 0.25;
  }
  if (kind === "whiff") { burst(A, out, t, { kind: "pink", type: "bandpass", f: 700, f2: 2000, q: 1.4, peak: 0.22, len: 0.16, atk: 0.05 }); return 0.3; }
  if (kind === "cheer") {   // the crowd: a swell of voices (filtered noise bands with a slow rise)
    burst(A, out, t, { kind: "pink", type: "bandpass", f: 900, q: 0.8, peak: 0.42, len: 1.8, atk: 0.25 });
    burst(A, out, t + 0.1, { kind: "pink", type: "bandpass", f: 1800, q: 1.1, peak: 0.24, len: 1.5, atk: 0.3 });
    burst(A, out, t + 0.05, { kind: "pink", type: "lowpass", f: 500, peak: 0.25, len: 1.6, atk: 0.3 });
    return 2.4;
  }
  return 0;
}
// ---------- menu sounds ----------
export function uiSound(A, out, t, kind) {
  if (kind === "click") { tone(A, out, t, { f: 1250, type: "sine", peak: 0.18, len: 0.035 }); return 0.1; }
  if (kind === "open") {
    burst(A, out, t, { kind: "pink", type: "bandpass", f: 400, f2: 2200, q: 1, peak: 0.12, len: 0.25, atk: 0.08 });
    tone(A, out, t + 0.05, { f: 880, type: "sine", peak: 0.1, len: 0.25 });
    tone(A, out, t + 0.11, { f: 1318.5, type: "sine", peak: 0.08, len: 0.3 });
    return 0.5;
  }
  if (kind === "close") {
    burst(A, out, t, { kind: "pink", type: "bandpass", f: 2000, f2: 400, q: 1, peak: 0.12, len: 0.22, atk: 0.05 });
    tone(A, out, t + 0.03, { f: 1046.5, f2: 660, type: "sine", peak: 0.08, len: 0.2, glide: 0.15 });
    return 0.4;
  }
  if (kind === "map") { burst(A, out, t, { kind: "pink", type: "bandpass", f: 1200, f2: 3000, q: 0.8, peak: 0.18, len: 0.18, atk: 0.04 }); return 0.3; }
  if (kind === "switch") { burst(A, out, t, { type: "bandpass", f: 2400, q: 5, peak: 0.3, len: 0.03 }); return 0.1; }
  // race start lights: a beep per count, a higher longer one on GO
  if (kind === "count") { tone(A, out, t, { f: 880, type: "triangle", peak: 0.22, len: 0.22 }); return 0.4; }
  if (kind === "go") { tone(A, out, t, { f: 1760, type: "triangle", peak: 0.24, len: 0.6 }); tone(A, out, t, { f: 880, type: "sine", peak: 0.12, len: 0.6 }); return 0.9; }
  // a soft two-note chime for on-screen messages
  if (kind === "notify") { tone(A, out, t, { f: 987.8, type: "sine", peak: 0.07, len: 0.16 }); tone(A, out, t + 0.08, { f: 1318.5, type: "sine", peak: 0.06, len: 0.3 }); return 0.5; }
  return 0;
}

// ---------- stage 18.1: the gaps ----------
// pulling the trigger on an empty gun
export function dryFire(A, out, t) {
  burst(A, out, t, { type: "bandpass", f: 3400, q: 6, peak: 0.35, len: 0.018 });
  tone(A, out, t + 0.004, { f: 2100, type: "square", peak: 0.03, len: 0.02 });
  return 0.1;
}
// where a bullet lands: chips off concrete (now and then a ricochet whine), a ping on metal, a thud in dirt
export function impact(A, out, t, kind = "wall", far = 0) {
  if (kind === "metal") {
    burst(A, out, t, { type: "highpass", f: 2500, peak: 0.35, len: 0.03 });
    tone(A, out, t, { f: rnd(1700, 2100), type: "triangle", peak: 0.07, len: 0.22 });
    tone(A, out, t, { f: rnd(2600, 3100), type: "sine", peak: 0.04, len: 0.16 });
    return 0.4;
  }
  if (kind === "ground") { burst(A, out, t, { kind: "pink", type: "lowpass", f: 900, peak: 0.35, len: 0.06 }); return 0.15; }
  burst(A, out, t, { type: "bandpass", f: rnd(1800, 2800), q: 1.2, peak: 0.4, len: 0.05 });
  if (Math.random() < 0.3 && far < 0.5) tone(A, out, t + 0.01, { f: rnd(2800, 3600), f2: rnd(1300, 1800), type: "sine", peak: 0.035, len: 0.3, glide: 0.3 });
  return 0.4;
}
// a jump: cloth whoosh and a shoe scuff
export function jump(A, out, t) {
  burst(A, out, t, { kind: "pink", type: "bandpass", f: 500, f2: 1500, q: 0.8, peak: 0.16, len: 0.16, atk: 0.03 });
  burst(A, out, t, { type: "bandpass", f: 2200, q: 1.5, peak: 0.12, len: 0.03 });
  return 0.3;
}
// thunder: a crack when close, then a long rolling rumble with a few swells
export function thunder(A, out, t, far = 0.5) {
  const near = 1 - far;
  if (near > 0.45) burst(A, out, t, { type: "highpass", f: 900, peak: 0.5 * near, len: 0.25 });
  const s = noiseSrc(A, "brown"), lp = filt(A, "lowpass", 380 * (0.6 + near), 0.6), g = gainN(A);
  lp.frequency.setTargetAtTime(90, t + 0.3, 1.4);
  const len = rnd(4, 6.5), p = g.gain;
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(0.9, t + 0.08 + far * 0.4);
  let at = t + 0.5;
  for (let i = 0; i < 3; i++) { p.setTargetAtTime(rnd(0.25, 0.6), at, 0.25); at += rnd(0.5, 1.2); }
  p.setTargetAtTime(0.0001, at, len / 5);
  s.connect(lp); lp.connect(g); g.connect(out);
  s.start(t, Math.random()); s.stop(at + len);
  return at + len - t;
}
// a heavy vehicle's air brakes letting go
export function airBrake(A, out, t) {
  burst(A, out, t, { type: "highpass", f: 2800, peak: 0.28, len: 0.7, atk: 0.015 });
  return 1.0;
}
// a traffic car's horn: two notes a third apart through a nasal filter
const HORN = { car: [415, 523], sports: [466, 587], super: [494, 622], suv: [370, 466], van: [349, 440], diesel: [233, 294], bike: [587, 740] };
export function hornNotes(kind) { return HORN[kind] || HORN.car; }
export function horn(A, out, t, kind = "car", taps = 1) {
  const [f1, f2] = hornNotes(kind), bp = filt(A, "bandpass", 1200, 0.9), lp = filt(A, "lowpass", 3200);
  bp.connect(lp); lp.connect(out);
  let at = t;
  for (let i = 0; i < taps; i++) {
    const len = taps > 1 ? 0.16 : rnd(0.35, 0.6);
    for (const f of [f1, f2]) {
      const o = A.ctx.createOscillator(), g = gainN(A);
      o.type = "sawtooth"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.12, at + 0.015);
      g.gain.setValueAtTime(0.12, at + len); g.gain.linearRampToValueAtTime(0.0001, at + len + 0.04);
      o.connect(g); g.connect(bp); o.start(at); o.stop(at + len + 0.06);
    }
    at += len + 0.1;
  }
  return at - t + 0.1;
}

// ---------- stage 23: a zombie's groan (a low throaty voice through a moving formant, breathy on top) ----------
export function groan(A, out, t, deep = 0, far = 0) {
  const len = rnd(0.8, 1.5) * (1 + deep * 0.4), f0 = rnd(78, 112) * (1 - deep * 0.3);
  const o = A.ctx.createOscillator(), o2 = A.ctx.createOscillator(), b = filt(A, "bandpass", rnd(420, 620), 3.5), lp = filt(A, "lowpass", 1400 - far * 900, 0.6), g = gainN(A);
  o.type = "sawtooth"; o2.type = "sawtooth";
  o.frequency.setValueAtTime(f0 * 1.15, t); o.frequency.linearRampToValueAtTime(f0, t + len * 0.4); o.frequency.linearRampToValueAtTime(f0 * 0.82, t + len);
  o2.frequency.setValueAtTime(f0 * 1.17, t); o2.frequency.linearRampToValueAtTime(f0 * 0.84, t + len);
  b.frequency.setValueAtTime(rnd(380, 520), t); b.frequency.linearRampToValueAtTime(rnd(650, 900), t + len * 0.5); b.frequency.linearRampToValueAtTime(rnd(350, 450), t + len);
  const p = g.gain; p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(0.32, t + 0.12); p.setValueAtTime(0.32, t + len * 0.6); p.linearRampToValueAtTime(0.0001, t + len);
  o.connect(b); o2.connect(b); b.connect(lp); lp.connect(g); g.connect(out);
  o.start(t); o2.start(t); o.stop(t + len + 0.05); o2.stop(t + len + 0.05);
  burst(A, out, t, { kind: "pink", type: "bandpass", f: 900, q: 1.2, peak: 0.08, len: len * 0.9, atk: 0.1 });
  return len + 0.2;
}

