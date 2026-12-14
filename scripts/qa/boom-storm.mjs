// QA explosion storm: rows of parked cars, traffic, barrels and the player round a blast, over and over.
// Watches step time, NaN, wrecks thrown under the ground / out of the map / into buildings, the player after the
// blast, and growth of scene objects across cycles (leaks).   node scripts/qa/boom-storm.mjs [cycles]
import { bootGame } from "../headless.mjs";

const CYC = +(process.argv[2] || 20);
let rs = 4242;
const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const m = await bootGame();
await m["39"].warmupAll();
const { ui } = await import("../../src/game/ctx.js");
ui.menuCtl.current = { isOpen: false, open: () => {}, close: () => {} };
const SC = await import("../../src/game/00-scene.js");
const L = m["01"], CB = m["02"], V = m["04"], P = m["05"], T = m["07"], D = m["10"], W = m["11"], C = m["18"], S = m["35"];
const CH = await import("../../src/game/chain-boom.js");
const fin = (...a) => a.every(Number.isFinite);
const issues = new Map();
const note = (k, msg) => { const e = issues.get(k); if (e) e.n++; else { issues.set(k, { n: 1, msg }); console.log(`${k}: ${msg}`); } };
function inside(p, r = 0.5) {
  for (const c of L.nearColliders(p.x, p.z, 1))
    if (p.x > c.x0 + r && p.x < c.x1 - r && p.z > c.z0 + r && p.z < c.z1 - r && p.y + 0.3 > (c.y0 || 0) && p.y + 0.3 < (c.y0 || 0) + c.h) return c;
  return null;
}
const countScene = () => { let n = 0; SC.scene.traverse(() => n++); return n; };
let simT = 0;
const steps = (n, each) => { for (let i = 0; i < n; i++) { simT += 1 / 60; const a = performance.now(); try { S.step(1 / 60, simT); } catch (e) { note("exception", e.stack.split("\n").slice(0, 3).join(" | ")); } const ms = performance.now() - a; each && each(ms); W.law.stars = 0; W.law.heat = 0; } };
P.session.mode = "foot";
const rp = L.roadPos;
const sceneAt = [];
let worstMs = 0;
for (let c = 0; c < CYC; c++) {
  const x0 = rp[1 + Math.floor(rnd() * (rp.length - 2))], z0 = rp[1 + Math.floor(rnd() * (rp.length - 2))] + (rnd() - 0.5) * 40;
  P.player.pos.set(x0 + 6 + rnd() * 4, CB.landHeightAt(x0 + 8, z0, 5), z0 + (rnd() - 0.5) * 6);
  P.player.down = 0; P.player.tumble = null; P.player.air = null; C.pl.hp = 100;
  steps(30);
  global.gc && global.gc();
  const before = countScene(), vBefore = V.vehicles.length;
  const mine = [];
  for (let i = 0; i < 24; i++) {
    const v = V.buildFromTraffic(T.TTYPES[i % T.TTYPES.length], 0x3a6ea5);
    v.pos.set(x0 + (i % 6 - 2.5) * 3.2, 0, z0 + (Math.floor(i / 6) - 1.5) * 5.5); v.heading = rnd() * 6.28;
    v.group.position.copy(v.pos); v.group.visible = true; v.vel.set(0, 0, 0);
    mine.push(v);
  }
  D.explodeAt(x0, z0, 1.5, null, true);
  if (c % 3 === 0) D.explodeAt(x0 + 5, z0 + 5, 1.5, null, true);
  steps(60 * 8, (ms) => { worstMs = Math.max(worstMs, ms); if (ms > 120) note("slow-frame", `${ms.toFixed(0)} ms frame during a chain of ${mine.length} cars (cycle ${c})`); });
  let wrecked = 0;
  for (const v of mine) {
    if (v.wreck) wrecked++;
    if (!fin(v.pos.x, v.pos.y, v.pos.z)) { note("wreck-nan", "a wreck's position is NaN"); continue; }
    if (v.pos.y < CB.groundHeightAt(v.pos.x, v.pos.z) - 1) note("wreck-under", `wreck under the ground ${v.pos.y.toFixed(2)} at ${v.pos.x.toFixed(1)},${v.pos.z.toFixed(1)}`);
    if (v.pos.y > 60) note("wreck-sky", `wreck still ${v.pos.y.toFixed(0)} m up after 8 s`);
    if (Math.hypot(v.pos.x - x0, v.pos.z - z0) > 80) note("wreck-far", `wreck thrown ${Math.hypot(v.pos.x - x0, v.pos.z - z0).toFixed(0)} m`);
    const b = inside(v.pos, 0.8); if (b) note("wreck-in-building", `wreck ended inside a building at ${v.pos.x.toFixed(1)},${v.pos.z.toFixed(1)}`);
  }
  const p = P.player.pos;
  if (!fin(p.x, p.y, p.z)) note("player-nan", "player NaN after a blast");
  else if (!P.player.air && p.y < CB.landHeightAt(p.x, p.z, p.y + 0.5) - 0.8) note("player-under", `player ${p.y.toFixed(2)} under the ground after a blast`);
  if (CH.chainPending() > 0) steps(120);
  // clean up what this cycle made
  for (const v of mine) { try { V.disposeVehicle(v); } catch (e) { note("dispose", String(e)); } }
  steps(60 * 3);
  global.gc && global.gc();
  const after = countScene();
  sceneAt.push([before, after, wrecked, V.vehicles.length - vBefore]);
}
console.log(`cycles ${CYC}; worst frame ${worstMs.toFixed(0)} ms; chain stats ${JSON.stringify(CH.chainStats)}`);
console.log("scene before/after/wrecked/leftover:", JSON.stringify(sceneAt));
console.log(`heap ${(process.memoryUsage().heapUsed / 1048576).toFixed(0)} MB`);
for (const [k, v] of issues) console.log(`  ${k} x${v.n}: ${v.msg}`);
process.exit(0);
