// A Web Audio stand-in that records everything, shared by the sound checks (check:audio, check:sounds).
// It throws on anything the browser would reject (NaN or infinite values, exponential ramps to 0,
// starting a source twice).
export const REC = { contexts: 0, nodes: 0, started: 0, endless: new Set(), errors: [] };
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
export class Osc extends Source { constructor(c) { super(c); this.type = "sine"; this.frequency = new Param(440); this.detune = new Param(0); this.wave = null; } setPeriodicWave(w) { if (!w || !w.re) bad("setPeriodicWave without a wave"); this.wave = w; this.type = "custom"; } }
class BufSrc extends Source { constructor(c) { super(c); this.buffer = null; this.loop = false; this.playbackRate = new Param(1); } }
export class FakeCtx {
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

