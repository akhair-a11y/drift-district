// QA monkey: random play through the real input handlers for N simulated minutes, watching for
// exceptions, NaN, falling through the world, leaving the map, stuck states and growth (scene objects, heap, step time).
// node --expose-gc scripts/qa/monkey.mjs [seed] [minutes]
import { bootGame } from "../headless.mjs";

const SEED = +(process.argv[2] || 1), MIN = +(process.argv[3] || 5);
let rs = SEED * 7919 + 13;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rnd() * a.length)];

const m = await bootGame();
const { ui } = await import("../../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const SC = await import("../../src/game/00-scene.js");
const L = m["01"], CB = m["02"], V = m["04"], P = m["05"], IN = m["06"], T = m["07"], PD = m["08"];
const D = m["10"], W = m["11"], PO = m["12"], C = m["18"], H = m["33"], S = m["35"];
const player = P.player, session = P.session;
if (process.env.WARM) { const t = Date.now(); await m["39"].warmupAll(); console.log("warmup", Date.now() - t, "ms"); }

const errs = new Map();
const issues = new Map();
const note = (k, msg) => { const e = issues.get(k); if (e) e.n++; else { issues.set(k, { n: 1, msg, t: simT.toFixed(1) }); console.log(`[${simT.toFixed(1)}s] ${k}: ${msg}`); } };
let simT = 0, frames = 0;
const ev = (code) => ({ code, key: code.replace(/^Key|^Digit/, "").toLowerCase(), repeat: false, target: null, preventDefault() {} });
const down = (c) => { try { H.onKeyDown(ev(c)); } catch (e) { rec(e, "keydown " + c); } };
const up = (c) => { try { H.onKeyUp(ev(c)); } catch (e) { rec(e, "keyup " + c); } };
function rec(e, where) {
  const k = (e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : String(e));
  const r = errs.get(k); if (r) r.n++; else { errs.set(k, { n: 1, where, t: simT.toFixed(1) }); console.log(`[${simT.toFixed(1)}s] EXCEPTION in ${where}: ${k}`); }
}
const fin = (...a) => a.every(Number.isFinite);
function countScene() { let n = 0; SC.scene.traverse(() => n++); return n; }

// a starting spot on a road
down("KeyW"); up("KeyW");
const held = new Set();
let inWallT = 0, actT = 0, tpT = 0, belowT = 0, stuckT = 0, lastPos = null;
const stepMs = [];
const modeT = {}; let maxSpd = 0, dist = 0, prevP = null; const carKinds = new Set();
const samples = [];
const MOVE = ["KeyW", "KeyS", "KeyA", "KeyD", "Space", "ShiftLeft"];
const lastActs = [];
function act() {
  const rr0 = rs;
  // release some held keys
  for (const k of [...held]) if (rnd() < 0.5) { up(k); held.delete(k); }
  const r = rnd();
  lastActs.push([simT.toFixed(1), r.toFixed(2), session.mode]); if (lastActs.length > 4) lastActs.shift();
  if (r < 0.35) { const k = pick(MOVE); down(k); held.add(k); }
  else if (r < 0.5) { down("KeyF"); up("KeyF"); }                         // get in / out / jump out / steal
  else if (r < 0.58) { C.mouse.l = rnd() < 0.7; }                         // fire
  else if (r < 0.62) { C.mouse.r = rnd() < 0.5; }                         // aim
  else if (r < 0.68) { const d = "Digit" + (1 + Math.floor(rnd() * 9)); down(d); up(d); }
  else if (r < 0.71) { down("KeyC"); up("KeyC"); }                        // crouch / prone / look back
  else if (r < 0.73) { down("KeyR"); up("KeyR"); }
  else if (r < 0.75) { down("KeyX"); held.add("KeyX"); }
  else if (r < 0.77) { down("KeyE"); up("KeyE"); }
  else if (r < 0.79) { down("KeyQ"); up("KeyQ"); }
  else if (r < 0.80) { down("KeyY"); up("KeyY"); }                        // rain
  else if (r < 0.83) { try { const p = session.mode === "drive" ? V.car.pos : player.pos; D.explodeAt(p.x + (rnd() - 0.5) * 16, p.z + (rnd() - 0.5) * 16, 1, null, true); } catch (e) { rec(e, "explodeAt"); } }
  else if (r < 0.85) { W.law.stars = Math.floor(rnd() * 6); W.law.heat = W.STAR_HEAT[W.law.stars]; W.law.lastSeen = D.simNow; }
  else if (r < 0.86) { C.set_god(!C.god); }
  else if (r < 0.90) { H.onMouseMove({ movementX: (rnd() - 0.5) * 600, movementY: (rnd() - 0.5) * 200, clientX: 640, clientY: 300, buttons: 0 }); }
  else if (r < 0.92) { try { ui.gameApi.current.setTod(rnd() * 24); } catch (e) { rec(e, "setTod"); } }
}
const G = m["17"], GS = await import("../../src/game/gunshop.js"), LF = await import("../../src/game/lifts.js"), WR = m["38"];
function pois() {
  const a = [[G.GARAGE.x, G.GARAGE.z], [G.STYLE.x, G.STYLE.z], [GS.GUNSHOP.x, GS.GUNSHOP.z + GS.GUNSHOP.D / 2 + 3], [GS.GUNSHOP.rx, GS.GUNSHOP.rz]];
  if (WR.arena) a.push([WR.arena.cx, WR.arena.cz]);
  for (const l of LF.LIFTS) a.push([l.x, l.z, l.y]);
  for (const q of LF.PADS) a.push([q.x, q.z, q.y ?? q.h]);
  for (const h of V.HELIPADS) a.push([h.x, h.z + 4]);
  return a;
}
function teleport() {
  if (rnd() < 0.6 && session.mode === "foot" && !player.air) { const q = pick(pois()); const y = q[2] ?? CB.landHeightAt(q[0], q[1], 50); player.pos.set(q[0] + (rnd() - 0.5) * 4, y, q[1] + (rnd() - 0.5) * 4); return; }
  // somewhere random on the map (on foot only; driving teleports the car)
  const x = (rnd() * 2 - 1) * (L.HALF - 30), z = (rnd() * 2 - 1) * (L.HALF - 30);
  if (session.mode === "foot" && !player.air) { player.pos.set(x, CB.landHeightAt(x, z, 50), z); player.vel?.set?.(0, 0, 0); }
}
const TOTAL = MIN * 60 * 60;
const t0 = Date.now();
global.gc && global.gc();
const heap0 = process.memoryUsage().heapUsed, scene0 = countScene();
for (frames = 0; frames < TOTAL; frames++) {
  const dt = rnd() < 0.01 ? 0.05 : 1 / 60;
  simT += dt;
  if (simT > actT) { act(); actT = simT + 0.3 + rnd() * 2.5; }
  if (simT > tpT) { teleport(); tpT = simT + 15 + rnd() * 30; }
  const a = performance.now();
  try { S.step(dt, simT); } catch (e) { rec(e, "step"); }
  const sms = performance.now() - a; stepMs.push(sms);
  if (sms > 120 && frames > 60) console.log(`[${simT.toFixed(1)}s] SPIKE ${sms.toFixed(0)} ms mode ${session.mode} car ${V.car?.kind}/${V.car?.type?.name} stars ${W.law.stars} acts ${JSON.stringify(lastActs)}`);
  // invariants
  modeT[session.mode] = (modeT[session.mode] || 0) + dt;
  if (session.mode === 'drive' && V.car) { carKinds.add(V.car.isHeli ? 'heli' : (V.car.kind || V.car.type || V.car.spec?.name || 'car')); maxSpd = Math.max(maxSpd, V.car.vel.length()); }
  const drv = session.mode === "drive" && V.car;
  const p = drv ? V.car.pos : player.pos;
  if (!fin(p.x, p.y, p.z)) { note("nan-player", `${session.mode} position NaN`); player.pos.set(0, 0, 0); if (V.car) { V.car.pos.set(0, 0, 0); V.car.vel.set(0, 0, 0); } }
  if (drv && !fin(V.car.vel.x, V.car.vel.z, V.car.heading)) note("nan-car", `car vel/heading NaN (${V.car.type || V.car.kind})`);
  if (Math.abs(p.x) > L.HALF + 60 || Math.abs(p.z) > L.HALF + 60) { if (!(V.car && V.car.racing)) note("out-of-map", `${session.mode} at ${p.x.toFixed(0)},${p.z.toFixed(0)} (HALF ${L.HALF})`); }
  const g = CB.landHeightAt(p.x, p.z, p.y + 0.5);
  if (session.mode === "foot" && !player.air && p.y < g - 1.0 && !(V.car && V.car.racing)) { belowT += dt; if (belowT > 1) note("below-ground-foot", `on foot ${(g - p.y).toFixed(2)} m under ground at ${p.x.toFixed(1)},${p.z.toFixed(1)}`); } else belowT = 0;
  if (session.mode === "foot" && !player.air) {
    let inB = null; for (const c of L.nearColliders(p.x, p.z, 1)) if (p.x > c.x0 + 0.25 && p.x < c.x1 - 0.25 && p.z > c.z0 + 0.25 && p.z < c.z1 - 0.25 && p.y + 0.9 > (c.y0 || 0) && p.y + 0.9 < (c.y0 || 0) + c.h) { inB = c; break; }
    if (inB) { inWallT += dt; if (inWallT > 1.5) { note("foot-in-wall", `on foot inside a collider [${inB.x0.toFixed(1)}..${inB.x1.toFixed(1)}]x[${inB.z0.toFixed(1)}..${inB.z1.toFixed(1)}] y0 ${inB.y0} h ${inB.h} at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`); inWallT = -1e9; } } else inWallT = 0;
  }
  if (drv && !V.car.isHeli && V.car.pos.y < CB.landHeightAt(p.x, p.z, p.y + 2) - 1.5 && !V.car.racing) note("below-ground-car", `car ${(g - p.y).toFixed(2)} m under ground at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
  if (frames % 60 === 0) {
    for (const v of V.vehicles) if (!fin(v.pos.x, v.pos.y, v.pos.z, v.vel.x, v.vel.z)) note("nan-vehicle", `a vehicle has NaN (${v.kind || v.type})`);
    for (const t of T.traffic) if (t && t.pos && !fin(t.pos.x, t.pos.z)) note("nan-traffic", "traffic car NaN");
    for (const q of PD.peds) if (q && q.pos && !fin(q.pos.x, q.pos.z)) note("nan-ped", "ped NaN");
    if (!fin(C.camYaw, C.camPitch, SC.camera.position.x, SC.camera.position.y)) note("nan-camera", "camera NaN");
  }
  if (frames % (60 * 60) === 0) {
    global.gc && global.gc();
    const n = countScene(), h = process.memoryUsage().heapUsed;
    const sm = stepMs.slice(-3600); const avg = sm.reduce((a, b) => a + b, 0) / sm.length;
    samples.push({ min: frames / 3600, scene: n, heapMB: +(h / 1048576).toFixed(1), stepAvg: +avg.toFixed(2), stepMax: +Math.max(...sm).toFixed(1), mode: session.mode, stars: W.law.stars });
  }
}
global.gc && global.gc();
const scene1 = countScene(), heap1 = process.memoryUsage().heapUsed;
console.log(JSON.stringify(samples));
console.log(`seed ${SEED}: ${MIN} sim min in ${((Date.now() - t0) / 1000).toFixed(0)} s; scene ${scene0} -> ${scene1}; heap ${(heap0 / 1048576).toFixed(0)} -> ${(heap1 / 1048576).toFixed(0)} MB`);
console.log('modes', JSON.stringify(Object.fromEntries(Object.entries(modeT).map(([k,v])=>[k,+v.toFixed(0)]))), 'cars', [...carKinds].join(','), 'maxSpd', maxSpd.toFixed(1));
console.log(`exceptions: ${errs.size} kinds; issues: ${issues.size} kinds`);
for (const [k, v] of errs) console.log(`  EXC x${v.n} first ${v.t}s in ${v.where}: ${k}`);
for (const [k, v] of issues) console.log(`  ${k} x${v.n} first ${v.t}s: ${v.msg}`);
process.exit(0);
