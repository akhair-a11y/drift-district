// QA police soak: 5 stars held for many simulated minutes while the player drives around the city fast (own car,
// then a stolen car, then on foot shooting), with the full game step. Watches police cars, officers and helicopters:
// NaN, inside buildings, under the ground, stuck far from you, unbounded counts, exceptions.
// node scripts/qa/police-soak.mjs [seed] [minutes]
import { bootGame } from "../headless.mjs";

const SEED = +(process.argv[2] || 1), MIN = +(process.argv[3] || 10);
let rs = SEED * 48271 + 11;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const L = m["01"], CB = m["02"], V = m["04"], P = m["05"], K = m["06"].keys, T = m["07"], PD = m["08"], D = m["10"], W = m["11"];
const HQ = m["13"], LL = m["14"], C = m["18"], S = m["35"];
const fin = (...a) => a.every(Number.isFinite);
const issues = new Map();
let simT = 0;
const note = (k, msg) => { const e = issues.get(k); if (e) e.n++; else { issues.set(k, { n: 1, msg, t: simT.toFixed(0) }); console.log(`[${simT.toFixed(0)}s] ${k}: ${msg}`); } };
function inside(p, r = 0.4) {
  for (const c of L.nearColliders(p.x, p.z, 1))
    if (p.x > c.x0 + r && p.x < c.x1 - r && p.z > c.z0 + r && p.z < c.z1 - r && (p.y || 0) + 0.3 > (c.y0 || 0) && (p.y || 0) + 0.3 < (c.y0 || 0) + c.h) return c;
  return null;
}
C.set_god(true);
P.session.mode = "drive"; V.set_car(V.ownCar);
let goal = null;
const newGoal = () => { const rp = L.roadPos; const a = rp[Math.floor(rnd() * rp.length)], b = (rnd() * 2 - 1) * (L.HALF - 40); goal = rnd() < 0.5 ? { x: a, z: b } : { x: b, z: a }; };
newGoal();
const stuck = new Map();
let maxPolice = 0, maxCops = 0, maxHelis = 0, phase = "own";
const t0 = Date.now();
const frames = MIN * 3600;
let lastPos = null, stillT = 0, phaseT = 0;
for (let f = 0; f < frames; f++) {
  simT += 1 / 60; phaseT += 1 / 60;
  W.law.stars = 5; W.law.heat = W.STAR_HEAT[5]; W.law.lastSeen = D.simNow;
  C.pl.hp = 100; if (LL.overlayT > 0 && f % 60 === 0) {/* wasted/busted overlay plays out */}
  // drive toward the goal
  const drv = P.session.mode === "drive" && V.car;
  if (drv) {
    const v = V.car, dx = goal.x - v.pos.x, dz = goal.z - v.pos.z;
    if (Math.hypot(dx, dz) < 25 || phaseT > 40) { newGoal(); phaseT = 0; }
    let e = Math.atan2(dx, dz) - v.heading; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
    K.f = true; K.l = e > 0.15; K.r = e < -0.15; K.hb = Math.abs(e) > 1.4 && v.vel.length() > 12; K.nitro = rnd() < 0.3;
    // unstick: reverse for a moment
    const sp = v.vel.length();
    stillT = sp < 1 ? stillT + 1 / 60 : 0;
    if (stillT > 2) { K.f = false; K.b = true; if (stillT > 3.2) { stillT = 0; K.b = false; newGoal(); } } else K.b = false;
    if (v.wreck || v.health <= 0) { v.health = 100; v.wreck = false; D.repairVehicle && D.repairVehicle(v); }
  } else if (P.session.mode === "foot") {
    for (const k in K) K[k] = false;
    K.f = rnd() < 0.5; C.mouse.l = rnd() < 0.4; C.mouse.r = C.mouse.l;
  }
  if (f % (60 * 120) === 0 && f > 0) {   // switch what the player does every 2 minutes
    phase = ["own", "foot", "steal", "own"][Math.floor(f / 7200) % 4];
    if (phase === "own") { P.session.mode = "drive"; V.set_car(V.ownCar); V.ownCar.pos.set(V.car.pos.x, 0, V.car.pos.z); }
    if (phase === "foot") { const p = (V.car || P.player).pos; P.session.mode = "foot"; P.player.pos.set(p.x + 3, CB.landHeightAt(p.x + 3, p.z, 20), p.z); }
    if (phase === "steal") { const v = V.buildFromTraffic(T.TTYPES[Math.floor(rnd() * T.TTYPES.length)], 0x445566); const p = (V.car || P.player).pos; v.pos.set(p.x, 0, p.z); V.set_car(v); P.session.mode = "drive"; }
  }
  try { S.step(1 / 60, simT); } catch (e) { note("exception", e.stack.split("\n").slice(0, 3).join(" | ")); }
  if (f % 30) continue;
  const me = P.session.mode === "drive" && V.car ? V.car.pos : P.player.pos;
  let np = 0;
  for (const v of V.vehicles) {
    if (v.kind !== "police" || v.remote) continue;
    np++;
    if (!v.ai) continue;
    if (!fin(v.pos.x, v.pos.y, v.pos.z, v.vel.x, v.vel.z, v.heading)) { note("police-nan", "police car NaN"); continue; }
    if (v.group && v.group.visible === false) continue;
    const c = inside(v.pos, 0.5);
    if (c) note("police-in-building", `police car inside a building at ${v.pos.x.toFixed(1)},${v.pos.z.toFixed(1)} (collider ${c.x0.toFixed(0)}..${c.x1.toFixed(0)} x ${c.z0.toFixed(0)}..${c.z1.toFixed(0)})`);
    if (v.pos.y < CB.groundHeightAt(v.pos.x, v.pos.z) - 1.2) note("police-under", `police car under the ground at ${v.pos.x.toFixed(1)},${v.pos.z.toFixed(1)}`);
    if (Math.abs(v.pos.x) > L.HALF + 5 || Math.abs(v.pos.z) > L.HALF + 5) note("police-out", `police car outside the map at ${v.pos.x.toFixed(0)},${v.pos.z.toFixed(0)}`);
    const d = Math.hypot(v.pos.x - me.x, v.pos.z - me.z), s = stuck.get(v) || { t: 0, x: v.pos.x, z: v.pos.z };
    if (v.ai.active && !v.ai.deployed && !v.wreck && d > 50 && Math.hypot(v.pos.x - s.x, v.pos.z - s.z) < 2) { s.t += 0.5; if (s.t > 30) { note("police-stuck", `police car hasn't moved for 30 s, ${d.toFixed(0)} m from you at ${v.pos.x.toFixed(1)},${v.pos.z.toFixed(1)} (stuckT ${v.ai.stuckT.toFixed(1)} revT ${v.ai.revT.toFixed(1)} wp ${v.ai.wp ? v.ai.wp.x.toFixed(0) + ',' + v.ai.wp.z.toFixed(0) : '-'} h ${v.heading.toFixed(2)} y ${v.pos.y.toFixed(2)})`); s.t = -1e9; } }
    else { s.t = 0; s.x = v.pos.x; s.z = v.pos.z; }
    stuck.set(v, s);
  }
  let nc = 0;
  for (const p of PD.peds) {
    if (!p.cop) continue;
    if ((p.state === "cop" || p.state === "down" || p.state === "getup") && Math.hypot(p.pos.x - me.x, p.pos.z - me.z) < 150) nc++;
    if (!p.pos || !fin(p.pos.x, p.pos.z)) { note("cop-nan", "officer NaN"); continue; }
    if (p.state === "cop" && inside({ x: p.pos.x, y: p.pos.y || 0, z: p.pos.z }, 0.3)) { const c = inside({ x: p.pos.x, y: p.pos.y || 0, z: p.pos.z }, 0.3); note("cop-in-building", `officer inside a building at ${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)} y ${(p.pos.y||0).toFixed(2)} collider ${c.x0.toFixed(1)}..${c.x1.toFixed(1)} x ${c.z0.toFixed(1)}..${c.z1.toFixed(1)} y0 ${(c.y0||0).toFixed(1)} h ${c.h.toFixed(1)} state ${p.state} dep ${!!p.copCar}`) };
  }
  const nh = HQ.liveHelis().length;
  for (const h of HQ.helis) if (h.on && h.pos && !fin(h.pos.x, h.pos.y, h.pos.z)) note("heli-nan", "police heli NaN");
  if (f % 3600 === 0) { const cops = PD.peds.filter((q) => q.cop).length, near = PD.peds.filter((q) => q.cop && q.state === 'cop' && Math.hypot(q.pos.x - me.x, q.pos.z - me.z) < 60).length; console.log(`min ${f / 3600}: cops ${cops}/${PD.peds.length} peds, within 60 m ${near}, police cars ${np}, phase ${phase}`); }
  maxPolice = Math.max(maxPolice, np); maxCops = Math.max(maxCops, nc); maxHelis = Math.max(maxHelis, nh);
  if (!fin(me.x, me.y, me.z)) { note("player-nan", "player NaN"); P.player.pos.set(0, 0, 0); }
}
console.log(`seed ${SEED}: ${MIN} sim min in ${((Date.now() - t0) / 1000).toFixed(0)} s; max police cars ${maxPolice}, officers ${maxCops}, helis ${maxHelis}; vehicles now ${V.vehicles.length}`);
for (const [k, v] of issues) console.log(`  ${k} x${v.n} first ${v.t}s: ${v.msg}`);
process.exit(0);
