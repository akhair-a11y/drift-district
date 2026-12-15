// R20 grenade and knife sounds: the pin pulled, the spoon flicking off, the throw, a grenade clinking on the street,
// the belt buckled on, a knife out of and back into its sheath, a slash, a stab landing. Real recordings: Kenney's
// "RPG Audio" and "Impact Sounds" packs (CC0; public/gear/sfx/, see assets/models/CREDITS-grenades.md), decoded
// once and played through 37-audio.js (placed in the world, mixed, capped). Until a file has loaded (or where it
// can't), the Web Audio recipe below plays instead.
import { noiseSrc } from "./audio-synth.js";
import { A as AUD, sfxRecipe } from "./37-audio.js";

const FILES = {
  pin: ["metalLatch"], spoon: ["metalClick"], throw: ["cloth3"], bounce: ["impactMetal_light_000", "impactMetal_light_002", "impactMetal_light_004"],
  belt: ["clothBelt", "beltHandle1"], draw: ["drawKnife1", "drawKnife2"], sheathe: ["handleSmallLeather"], slash: ["knifeSlice", "knifeSlice2"], stab: ["impactSoft_medium_001"],
};
const BUF = new Map();   // name -> AudioBuffer (or "loading" / "bad")
let started = false;
function load(A) {
  if (started || !A || !A.ctx || typeof fetch !== "function") return;
  started = true;
  const base = (import.meta.env && import.meta.env.BASE_URL) || "/";
  for (const list of Object.values(FILES)) for (const n of list) {
    if (BUF.has(n)) continue;
    BUF.set(n, "loading");
    fetch(base + "gear/sfx/" + n + ".mp3").then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((ab) => new Promise((ok, no) => A.ctx.decodeAudioData(ab, ok, no)))
      .then((b) => BUF.set(n, b), () => BUF.set(n, "bad"));
  }
}
export function preloadNadeSfx() { load(AUD); }
// play a recording into the shot's output: `belt` is two in a row (the webbing, then the buckle)
function fileRecipe(kind) {
  const list = FILES[kind];
  if (!list) return null;
  const pick = kind === "belt" ? list : [list[(Math.random() * list.length) | 0]];
  const bufs = pick.map((n) => BUF.get(n));
  if (!bufs.every((b) => b && typeof b === "object")) return null;
  return function nadeFile(A, out, t) {
    let at = t, end = 0;
    for (const b of bufs) {
      const src = A.ctx.createBufferSource();
      src.buffer = b; src.playbackRate.value = 0.94 + Math.random() * 0.12;
      src.connect(out); src.start(at);
      end = at - t + b.duration; at += b.duration * 0.55;
    }
    return end + 0.05;
  };
}

const rnd = (a, b) => a + Math.random() * (b - a);
function filt(A, type, f, q = 0.7) { const b = A.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
function env(g, t, peak, len, atk = 0.002) {
  const p = g.gain;
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(peak, t + atk);
  p.setTargetAtTime(0.0001, t + atk, Math.max(0.004, len / 5));
}
function noise(A, out, t, { kind = "white", type = "bandpass", f = 2000, f2 = null, q = 1, peak = 0.5, len = 0.05, atk = 0.002 }) {
  const s = noiseSrc(A, kind), b = filt(A, type, f, q), g = A.ctx.createGain();
  g.gain.value = 0;
  if (f2 != null) b.frequency.exponentialRampToValueAtTime(Math.max(40, f2), t + len);
  env(g, t, peak, len, atk);
  s.connect(b); b.connect(g); g.connect(out);
  s.start(t, Math.random() * 1.5); s.stop(t + len * 1.8 + 0.05);
}
function ring(A, out, t, { f = 3200, peak = 0.2, len = 0.06, parts = [1, 2.31, 3.87] }) {
  parts.forEach((m, i) => {
    const o = A.ctx.createOscillator(), g = A.ctx.createGain();
    o.type = "sine"; o.frequency.value = f * m * rnd(0.985, 1.015); g.gain.value = 0;
    env(g, t, peak / (1 + i * 0.9), len / (1 + i * 0.5), 0.001);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + len * 2 + 0.05);
  });
}
const R = {
  pin(A, out, t) {   // the ring pulled: a scrape of the split pin, then the light ring of the pull ring
    noise(A, out, t, { f: 4200, f2: 6500, q: 2, peak: 0.25, len: 0.09 });
    ring(A, out, t + 0.07, { f: 2600, peak: 0.16, len: 0.12 });
    return 0.4;
  },
  spoon(A, out, t) {   // the spoon (lever) springs off: a sharp ping and a click
    noise(A, out, t, { f: 3000, q: 3, peak: 0.5, len: 0.015 });
    ring(A, out, t + 0.005, { f: 1900, peak: 0.22, len: 0.25, parts: [1, 2.7, 4.1] });
    return 0.5;
  },
  throw(A, out, t) {   // the arm's whoosh
    noise(A, out, t, { kind: "pink", f: 500, f2: 1400, q: 0.8, peak: 0.35, len: 0.22, atk: 0.06 });
    return 0.4;
  },
  bounce(A, out, t) {   // metal on the street: a dull clink
    noise(A, out, t, { f: 1500, q: 1.4, peak: 0.45, len: 0.03 });
    ring(A, out, t, { f: rnd(1100, 1500), peak: 0.18, len: 0.08, parts: [1, 2.13, 3.4] });
    return 0.3;
  },
  belt(A, out, t) {   // the belt buckled on: webbing rustle and the buckle's snap
    noise(A, out, t, { kind: "pink", f: 1200, q: 0.7, peak: 0.25, len: 0.25, atk: 0.04 });
    noise(A, out, t + 0.32, { f: 2600, q: 2.5, peak: 0.5, len: 0.02 });
    ring(A, out, t + 0.32, { f: 1500, peak: 0.12, len: 0.06 });
    return 0.6;
  },
  draw(A, out, t) {   // a blade sliding out of leather, ending in a little ring
    noise(A, out, t, { f: 2800, f2: 5200, q: 1.5, peak: 0.28, len: 0.2, atk: 0.03 });
    ring(A, out, t + 0.18, { f: 4200, peak: 0.07, len: 0.3, parts: [1, 1.51, 2.6] });
    return 0.6;
  },
  sheathe(A, out, t) {   // into the sheath and home with a soft thump
    noise(A, out, t, { f: 3800, f2: 1800, q: 1.4, peak: 0.24, len: 0.16, atk: 0.02 });
    noise(A, out, t + 0.16, { kind: "pink", type: "lowpass", f: 500, peak: 0.4, len: 0.04 });
    return 0.4;
  },
  slash(A, out, t) {   // a quick swish through the air
    noise(A, out, t, { kind: "white", f: 1800, f2: 4200, q: 1.1, peak: 0.3, len: 0.12, atk: 0.03 });
    return 0.25;
  },
  stab(A, out, t) {   // a dull thud
    noise(A, out, t, { kind: "pink", type: "lowpass", f: 400, peak: 0.5, len: 0.06 });
    return 0.2;
  },
};
const opts = { pin: { ref: 3, max: 40 }, spoon: { ref: 3, max: 45 }, throw: { ref: 3, max: 35 }, bounce: { ref: 4, max: 60, key: "nadeb", gap: 0.05 }, belt: { ref: 3, max: 30 }, draw: { ref: 3, max: 35 }, sheathe: { ref: 3, max: 30 }, slash: { ref: 3, max: 30 }, stab: { ref: 3, max: 30 } };
export function sfxNade(kind, p) {
  if (!p) return false;
  load(AUD);
  const r = fileRecipe(kind) || R[kind];
  if (!r) return false;
  try { return sfxRecipe(r, p.x, p.y, p.z, { ...opts[kind], tag: "nade-" + kind }); } catch (e) { return false; }
}
