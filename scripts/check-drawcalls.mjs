// check:drawcalls — how many objects the game draws per frame where players start, and at a few other spots, with
// the draw culling of src/game/draw-cull.js on and off (docs/handoff/draw-perf.md).
//
// Headless, the real three.js renderer runs against a stub WebGL (headless.mjs), so the CPU side of drawing (culling,
// sorting, state and uniform setup, the draw calls) is real work and is measured; the GPU's own time can't be.
// Same start-up as check:start / sea-perf (the warm-up behind the loading screen, then a click), then on foot at each
// spot the camera turns a full circle (8 headings): at each heading the draws are counted, main view and the sun's
// shadow map apart (renderer.info counts the main view only), with the culling on and off in turn, so the two read
// the same world at the same moment. Then the CPU time of the frame's draw (renderFrame) and of the whole frame,
// in alternating blocks with the culling on and off (thread CPU, scripts/cpu-time.mjs).
//
// Gates (exit code 1):
//   - the start spot draws at most START_MAX objects per frame in the main view, and at most START_ALL with the
//     shadow map's draws
//   - no spot draws more with the culling on than off (main view and shadow map), and every spot is under its line
//     in LIMITS (today's counts with headroom, so a spot that gets dearer shows up here)
//   - the culling costs no CPU: the draw's CPU time with it on is no more than with it off, plus a margin for the
//     clock's ticks (CPU_SLACK)
//   - what it must never skip is drawn: an object in view, a glowing far light, a room you're inside or in front of,
//     an instanced set in view; and nothing it does touches .visible or frustumCulled outside its own sets
//   node scripts/check-drawcalls.mjs           the check
//   node scripts/check-drawcalls.mjs --json    the numbers as one JSON line (for docs/handoff/draw-perf.md)
import { bootGame } from "./headless.mjs";
import { cpuMs, cpuClock } from "./cpu-time.mjs";

const JSON_OUT = process.argv.includes("--json");
const warn0 = console.warn; console.warn = (...a) => { if (!String(a[0]).includes("not power of two")) warn0(...a); };
let failed = 0;
const fail = (msg) => { failed++; console.error("FAIL:", msg); };
const ok = (msg) => { if (!JSON_OUT) console.log("ok:", msg); };

const DC = await import("../src/game/draw-cull.js");
const m = await bootGame();
const THREE = await import("three");
const Z = m["00"], G = m["21"], S = m["35"], K = m["06"].keys, P = m["05"], IH = m["33"], CM = m["18"];
const W = await import("../src/game/39-warmup.js");
const C = await import("../src/game/ctx.js");
const CK = await import("../src/game/city-kit.js");
const IW = await import("../src/game/isles/isle-world.js");
const IK = await import("../src/game/interior-kit.js");
const { landHeightAt } = await import("../src/game/02-city-build.js");
const r = Z.renderer, CULL = DC.CULL;

// the browser's start-up: the warm-up behind the loading screen, then a click starts the game (as check:start)
C.ui.menuCtl ||= {}; C.ui.menuCtl.current = { isOpen: false, open() {}, close() {} };
W.init(); C.boot.ready = false;
C.ui.setLoad = () => {};
let t = 0;
const calm = () => { const L = m["11"].law; L.stars = 0; L.heat = 0; if (L.reports) L.reports.length = 0; m["18"].pl.hp = 100; };
const step = (dt = 1 / 60) => { t += dt; S.step(dt, t); CK.updateCity(Z.camera, Z.scene.fog ? Z.scene.fog.far : 1e9); calm(); };
const frame = (dt = 1 / 60) => { step(dt); G.renderFrame(dt); };
G.renderFrame(1 / 60);
for (let i = 0; i < 600 && !C.boot.ready; i++) { W.warmTick(); frame(); }
if (!C.boot.ready) fail("the warm-up never finished");
IH.onKeyDown({ code: "KeyW", key: "w", preventDefault() {}, target: {} }); IH.onMouseDown({ button: 0, preventDefault() {} });
for (const k in K) if (typeof K[k] === "boolean") K[k] = false;
for (let i = 0; i < 90; i++) frame();
const pl = P.player;

// counting draws: every draw goes through renderer.renderBufferDirect (main view and shadow map alike)
const rbd = r.renderBufferDirect;
let counting = null;
r.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) {
  if (counting) { if (cam === Z.camera) counting.main++; else counting.shadow++; }
  return rbd.call(this, cam, sc, geo, mat, obj, grp);
};
const count = () => { counting = { main: 0, shadow: 0 }; G.renderFrame(1 / 60); const c = counting; counting = null; c.info = r.info.render.calls; return c; };

const heading = (k) => (k / 8) * Math.PI * 2;
const spots = [
  ["start", () => ({ x: SPAWN.x, z: SPAWN.z })],
  ["downtown", () => ({ x: 132, z: -78 })],
  ["beach", () => ({ x: 60, z: 298 })],
  ["docks", () => ({ x: 250, z: -300 })],
  ["sunset", () => ({ x: -200, z: 270 })],
  ["islands", () => { const c = IW.kingPt("center"); return { x: c.x + 20, z: c.z + 30, y: IW.KF.top }; }],
];
const SPAWN = { x: pl.pos.x, z: pl.pos.z };
const put = (p) => { pl.pos.set(p.x, p.y ?? landHeightAt(p.x, p.z, 50), p.z); pl.vel.set(0, 0, 0); pl.air = null; };
const rows = {};
for (const [name, at] of spots) {
  const p = at(); put(p);
  for (let i = 0; i < 90; i++) { put(p); frame(); }   // (lazy builds near the player, people and cars around: not counted)
  const R = rows[name] = { on: { main: 0, shadow: 0, info: 0 }, off: { main: 0, shadow: 0, info: 0 }, cpu: { on: 0, off: 0, onAll: 0, offAll: 0, n: 0 } };
  for (let k = 0; k < 8; k++) {
    CM.set_camYaw(heading(k));
    for (let i = 0; i < 8; i++) { put(p); frame(); }
    put(p); step();
    for (const mode of ["on", "off"]) {
      CULL.on = mode === "on";
      const c = count();
      R[mode].main += c.main / 8; R[mode].shadow += c.shadow / 8; R[mode].info += c.info / 8;
    }
    CULL.on = true;
  }
  // CPU: blocks of frames with the culling on and off in turn, the camera still turning
  for (let b = 0; b < 8; b++) for (const mode of (b % 2 ? ["off", "on"] : ["on", "off"])) {
    CULL.on = mode === "on";
    for (let i = 0; i < 12; i++) {
      CM.set_camYaw(heading(b) + i * 0.02);
      put(p);
      const a = cpuMs(); step(); const s0 = cpuMs(); G.renderFrame(1 / 60); const e = cpuMs();
      R.cpu[mode] += e - s0; R.cpu[mode + "All"] += e - a;
      if (mode === "on") R.cpu.n++;
    }
  }
  CULL.on = true;
  for (const k of ["on", "off"]) for (const f of ["main", "shadow", "info"]) R[k][f] = Math.round(R[k][f]);
  R.cpu = { on: +(R.cpu.on / R.cpu.n).toFixed(2), off: +(R.cpu.off / R.cpu.n).toFixed(2), onAll: +(R.cpu.onAll / R.cpu.n).toFixed(2), offAll: +(R.cpu.offAll / R.cpu.n).toFixed(2) };
}
put(SPAWN); CM.set_camYaw(0);
for (let i = 0; i < 30; i++) frame();

// ---------------------------------------------------------------- the gates
// the start spot: under its new bound (it drew 993 in the main view and 1,674 with the shadow map before the culling)
const START_MAX = 860, START_ALL = 1260;
// every spot: no more than the game drew there before the culling (main branch 8d801f2, these counts), with headroom
const LIMITS = { start: [993, 1674], downtown: [718, 1527], beach: [349, 686], docks: [823, 1196], sunset: [451, 765], islands: [223, 363] };
const HEAD = 1.1;
const st = rows.start;
if (st.on.main > START_MAX) fail(`the start spot draws ${st.on.main} objects in the main view (at most ${START_MAX})`);
else ok(`start spot: ${st.on.main} draws in the main view (was ${st.off.main} without the culling; at most ${START_MAX})`);
if (st.on.main + st.on.shadow > START_ALL) fail(`the start spot draws ${st.on.main + st.on.shadow} objects with the shadow map (at most ${START_ALL})`);
else ok(`start spot: ${st.on.main + st.on.shadow} draws with the shadow map (was ${st.off.main + st.off.shadow}; at most ${START_ALL})`);
for (const [k, R] of Object.entries(rows)) {
  if (R.on.main > R.off.main || R.on.shadow > R.off.shadow) fail(`${k}: the culling draws more, not less (main ${R.on.main} vs ${R.off.main}, shadow ${R.on.shadow} vs ${R.off.shadow})`);
  if (R.on.info !== R.on.main) fail(`${k}: renderer.info counts ${R.on.info} main-view draws, the count here ${R.on.main}`);
  const L = LIMITS[k];
  if (R.on.main > L[0] * HEAD) fail(`${k}: ${R.on.main} draws in the main view, over the ${Math.round(L[0] * HEAD)} line (${L[0]} before the culling + 10%)`);
  if (R.on.main + R.on.shadow > L[1] * HEAD) fail(`${k}: ${R.on.main + R.on.shadow} draws with the shadow map, over the ${Math.round(L[1] * HEAD)} line`);
}
ok(`every spot draws fewer objects with the culling and stays under its line (${Object.entries(rows).map(([k, R]) => `${k} ${R.on.main}+${R.on.shadow}`).join(", ")})`);
// CPU: the draw's CPU time over all spots, on vs off (alternating blocks), with a margin for the clock's ticks
const CPU_SLACK = 1.05;
const cOn = Object.values(rows).reduce((a, R) => a + R.cpu.on, 0), cOff = Object.values(rows).reduce((a, R) => a + R.cpu.off, 0);
if (cOn > cOff * CPU_SLACK) fail(`the draw takes more CPU with the culling (${cOn.toFixed(2)} vs ${cOff.toFixed(2)} ms summed over the spots)`);
else ok(`the draw's CPU time over the spots: ${cOn.toFixed(2)} ms with the culling, ${cOff.toFixed(2)} without (${cpuClock})`);

// ---------------------------------------------------------------- what must never be skipped
// (built here, after the measurements: new meshes take ids from the shared seeded random numbers)
const cam = Z.camera;
const drawn = () => { const main = new Set(), shadow = new Set(); counting = null; const prev = r.renderBufferDirect;
  r.renderBufferDirect = function (c, sc, geo, mat, obj, grp) { (c === cam ? main : shadow).add(obj); return prev.call(this, c, sc, geo, mat, obj, grp); };
  try { G.renderFrame(1 / 60); } finally { r.renderBufferDirect = prev; } return { main, shadow }; };
const look = (from, to) => { cam.position.copy(from); cam.lookAt(to); cam.updateMatrixWorld(); };
G.renderFrame(1 / 60);
const visBefore = new Map(); Z.scene.traverse((o) => visBefore.set(o, [o.visible, o.frustumCulled]));
{
  const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
  const at = (d, side = 0) => cam.position.clone().addScaledVector(fwd, d).add(new THREE.Vector3(-fwd.z, 0, fwd.x).multiplyScalar(side));
  const mk = (geo, mat, p) => { const o = new THREE.Mesh(geo, mat); o.position.copy(p); o.castShadow = true; Z.scene.add(o); o.updateMatrixWorld(); return o; };
  const near = mk(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x808080 }), at(6));
  const tinyDark = mk(new THREE.SphereGeometry(0.01, 6, 4), new THREE.MeshStandardMaterial({ color: 0x202020 }), at(120));
  const tinyLight = mk(new THREE.SphereGeometry(0.01, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff2020 }), at(120, 1));
  const tinyNeon = mk(new THREE.SphereGeometry(0.01, 6, 4), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x30ff60, emissiveIntensity: 2 }), at(120, 2));
  const empty = mk(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial(), at(10));
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x406080 }), 2);
  inst.frustumCulled = false; Z.scene.add(inst);
  const setInst = (a, b) => { inst.setMatrixAt(0, new THREE.Matrix4().makeTranslation(a.x, a.y, a.z)); inst.setMatrixAt(1, new THREE.Matrix4().makeTranslation(b.x, b.y, b.z)); inst.instanceMatrix.needsUpdate = true; };
  setInst(at(20), at(-30));
  for (let i = 0; i < 61; i++) G.renderFrame(1 / 60);   // (instanced sets are picked up every 60 frames)
  let D = drawn();
  if (!D.main.has(near)) fail("a box 6 m in front of the camera wasn't drawn");
  if (D.main.has(tinyDark)) fail("a dark 2 cm ball 120 m away was drawn (it spans a tenth of a pixel)");
  if (!D.main.has(tinyLight)) fail("a bright red light 120 m away wasn't drawn (it can bloom however small)");
  if (!D.main.has(tinyNeon)) fail("a bright emissive part 120 m away wasn't drawn (it can bloom however small)");
  if (D.main.has(empty) || D.shadow.has(empty)) fail("an empty mesh was drawn");
  if (!D.main.has(inst)) fail("an instanced set with one instance in view wasn't drawn");
  if (!D.shadow.has(near)) fail("the box in front of the camera cast no shadow");
  ok("drawn: what's in view, far glowing lights, instanced sets in view; skipped: sub-pixel parts, empty meshes");
  setInst(at(-30), at(-40, 5));
  D = drawn();
  if (D.main.has(inst)) fail("an instanced set with every instance behind the camera was drawn");
  inst.count = 0; setInst(at(20), at(25));
  D = drawn();
  if (D.main.has(inst)) fail("an instanced set of 0 instances was drawn");
  inst.count = 2;
  CULL.on = false; D = drawn(); CULL.on = true;
  if (!D.main.has(tinyDark)) fail("with the culling off, the far ball wasn't drawn (the switch doesn't work)");
  ok("instanced sets: skipped with every instance behind the camera or none at all");
  for (const o of [near, tinyDark, tinyLight, tinyNeon, empty, inst]) { Z.scene.remove(o); o.geometry.dispose(); }
}
// rooms: drawn from inside and from in front of the open wall, skipped from behind
{
  const bank = IK.INTERIORS.find((R) => R.name === "bank");
  if (!bank) fail("no bank room to test");
  else {
    const b = bank.bounds, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, y = 1.7;
    const tgt = new THREE.Vector3(cx, y, cz), sees = (D) => bank.meshes.some((x) => D.main.has(x));
    look(new THREE.Vector3(cx + 1, y, cz + 1), new THREE.Vector3(cx + 1, y, b.z0)); if (!sees(drawn())) fail("inside the bank, its room wasn't drawn");
    look(new THREE.Vector3(cx, y, b.z1 + 20), tgt); if (!sees(drawn())) fail("in front of the bank's doors, its room wasn't drawn");
    look(new THREE.Vector3(cx, y, b.z0 - 20), tgt); if (sees(drawn())) fail("behind the bank (its back wall closed), its room was drawn");
    look(new THREE.Vector3(b.x1 + 20, y, cz), tgt); if (sees(drawn())) fail("beside the bank (its side wall closed), its room was drawn");
    if (!DC.roomSeen(bank, { x: cx, z: b.z1 + 0.5 })) fail("in the bank's doorway, its room counts as unseen");
    ok("rooms: drawn from inside and from in front of the open wall, skipped from behind and beside");
  }
  const casino = IK.INTERIORS.find((R) => R.name === "casino");
  if (casino && !DC.roomSeen(casino, { x: casino.bounds.x0 - 50, z: casino.bounds.z0 - 50 })) fail("the casino (its outer walls are in its room) counts as unseen from outside");
}
// nothing the culling does changes what the game sees: .visible, and frustumCulled outside the instanced sets it took
{
  let changed = 0;
  Z.scene.traverse((o) => { const v = visBefore.get(o); if (!v) return; if (v[0] !== o.visible) changed++; if (v[1] !== o.frustumCulled && !o.isInstancedMesh) changed++; });
  if (changed) fail(`${changed} object(s) changed .visible or frustumCulled during the tests`);
  else ok("no object's .visible or frustumCulled changed (the culling only answers three's frustum test)");
}

if (JSON_OUT) { console.log(JSON.stringify({ clock: cpuClock, rows })); process.exit(failed ? 1 : 0); }
console.log(`per frame, mean over 8 headings; cpu = ${cpuClock} ms of the draw (renderFrame) / of the whole frame`);
console.log("spot       main view on / off   shadow map on / off   all on / off       cpu draw on / off    cpu frame on / off");
for (const [k, R] of Object.entries(rows))
  console.log(`${k.padEnd(10)} ${String(R.on.main).padStart(6)} / ${String(R.off.main).padEnd(9)} ${String(R.on.shadow).padStart(6)} / ${String(R.off.shadow).padEnd(11)} ${String(R.on.main + R.on.shadow).padStart(5)} / ${String(R.off.main + R.off.shadow).padEnd(9)} ${R.cpu.on.toFixed(2).padStart(6)} / ${R.cpu.off.toFixed(2).padEnd(11)} ${R.cpu.onAll.toFixed(2).padStart(6)} / ${R.cpu.offAll.toFixed(2)}`);
console.log(failed ? `\n${failed} problem(s)` : "\ncheck:drawcalls passed");
process.exit(failed ? 1 : 0);
