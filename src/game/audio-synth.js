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
function thump(A, out, t, { f = 120, f2 = 45, peak = 1, len = 0.25, drop = 0.06, type = "sine" }) {
  const o = A.ctx.createOscillator(), g = gainN(A);
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + drop);
  env(g, t, peak, len);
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
  const pk = run ? 0.42 : 0.26;
  burst(A, out, t, { type: "bandpass", f: rnd(900, 1500), q: 1.2, peak: pk, len: 0.045 });
  thump(A, out, t, { f: 90, f2: 50, peak: pk * 0.8, len: 0.05 });
  if (wet > 0.2) burst(A, out, t + 0.01, { type: "highpass", f: 2500, peak: pk * 0.6 * wet, len: 0.09 });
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
  return 0;
}
