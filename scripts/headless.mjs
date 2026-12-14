// Runs the real game modules in Node with a stub DOM + stub WebGL, so automated checks can
// build the city, the cars and the people and step the simulation without a browser.
// Nothing is drawn: only the game logic and the three.js scene graph run.
const noop = () => {};
// Repeatable runs: Math.random is a seeded generator (mulberry32), so a check sees the same "random" city, traffic,
// police and fights every run, on any machine. HEADLESS_SEED=<n> picks another seed (to hunt for weak spots);
// the default is 1. Checks that want a specific roll still swap Math.random themselves.
const SEED = Number(process.env.HEADLESS_SEED || 1) >>> 0;
let seedState = SEED || 1;
Math.random = () => {
  seedState = (seedState + 0x6d2b79f5) >>> 0;
  let t = seedState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
if (process.env.HEADLESS_SEED) console.log(`[headless] seed ${SEED}`);
const handler = {
  get(t, k) {
    if (k in t) return t[k];
    if (k === Symbol.toPrimitive) return () => 0;
    if (k === "then") return undefined;
    if (typeof k === "string" && /^[A-Z][A-Z0-9_]+$/.test(k)) return (t[k] = 1000 + [...k].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 90000, 7));
    return (t[k] = new Proxy(function () { return stub(); }, handler));
  },
  apply() { return stub(); },
  set(t, k, v) { t[k] = v; return true; },
};
function stub(extra = {}) { return new Proxy(Object.assign(function () {}, extra), handler); }

function fakeGL() {
  const gl = stub({
    VERSION: 7938, SHADING_LANGUAGE_VERSION: 35724,
    getParameter: (p) => (p === 7938 ? "WebGL 1.0" : p === 35724 ? "WebGL GLSL ES 1.0" : 16),
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getExtension: () => stub(),
    getContextAttributes: () => ({ antialias: true }),
    getShaderParameter: () => true, getProgramInfoLog: () => "", getShaderInfoLog: () => "",
    getSupportedExtensions: () => [], isContextLost: () => false, checkFramebufferStatus: () => 36053,
    getUniformLocation: () => ({}), getAttribLocation: () => 0, getError: () => 0,
  });
  gl.getProgramParameter = (prog, k) => (k === gl.LINK_STATUS ? true : 0);
  return gl;
}
function fakeEl(tag = "div") {
  const el = stub({
    tagName: tag.toUpperCase(), style: {}, width: 300, height: 150, clientWidth: 1280, clientHeight: 720, children: [],
    appendChild: (c) => c, removeChild: noop, addEventListener: noop, removeEventListener: noop, setAttribute: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }), focus: noop, requestPointerLock: noop,
    textContent: "", innerHTML: "",
  });
  el.getContext = (kind) => (kind === "2d" ? stub({ measureText: () => ({ width: 10 }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }) : fakeGL());
  return el;
}
globalThis.window = globalThis;
globalThis.devicePixelRatio = 1;
globalThis.document = stub({ createElement: fakeEl, createElementNS: (ns, t) => fakeEl(t), body: fakeEl("body"), addEventListener: noop, removeEventListener: noop, exitPointerLock: noop, pointerLockElement: null, hidden: false });
globalThis.addEventListener = noop; globalThis.removeEventListener = noop;
globalThis.requestAnimationFrame = () => 0; globalThis.cancelAnimationFrame = noop;
globalThis.__DD_HEADLESS = true;   // 39-warmup leaves its jobs to the checks (warmupAll / warmTick)
globalThis.localStorage = { getItem: () => null, setItem: noop, removeItem: noop };
if (!globalThis.navigator) globalThis.navigator = { userAgent: "node" };
globalThis.WebSocket = class { constructor() { } send() { } close() { } };
globalThis.Image = class { constructor() { this.style = {}; } set src(v) { if (this.onload) setTimeout(this.onload, 0); } };
globalThis.AudioContext = undefined;

export async function bootGame() {
  const { ui } = await import("../src/game/ctx.js");
  const cfg = await import("../src/config.js");
  const ref = () => ({ current: fakeEl() });
  const refs = {};
  for (const k of ["mountRef", "speedRef", "driftRef", "airRef", "vignetteRef", "promptRef", "minimapRef", "zoneRef", "clockRef", "starsRef", "healthRef", "healthWrapRef", "msgRef", "bigRef", "fadeRef", "nitroRef", "crossRef", "hitRef", "weapRef", "hpRef", "godRef", "armRef", "hurtRef", "nitroWrapRef", "hintRef", "stamRef", "scopeRef", "raceHudRef", "raceBigRef", "raceResRef", "mapRef", "raceDashRef", "raceCtlRef", "raceLockRef", "wIconRef"]) refs[k] = ref();
  Object.assign(ui, refs, {
    setMode: noop, setFreeCamOn: noop, setStarted: noop, setGarageUI: noop, setStyleUI: noop, setMapOn: noop, setWheel: noop, setNetInfo: noop, setCfg: noop,
    garageApi: { current: null }, styleApi: { current: null }, wheelSel: { current: 0 }, gameApi: { current: null }, menuCtl: { current: null },
    lookRef: { current: { ...cfg.DEFAULT_LOOK } }, cfgRef: { current: { ...cfg.DEFAULT_CFG, quality: "classic" } }, menuTabRef: { current: "" }, menuOpenRef: { current: false },
  });
  const files = (await import("node:fs")).readdirSync(new URL("../src/game/", import.meta.url)).filter((f) => /^\d\d-.*\.js$/.test(f)).sort();
  const mods = {};
  for (const f of files) mods[f.slice(0, 2)] = await import(`../src/game/${f}`);
  for (const f of files) { const m = mods[f.slice(0, 2)]; if (m.init && f.slice(0, 2) !== "36") m.init(); }
  return mods;
}
